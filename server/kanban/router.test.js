// Tests Kanban validation and HTTP contracts using in-memory model doubles.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createKanbanRouter = require('./router');
const { taskFields, deliverableLinks, promptRecordFields } = require('./validation');
const mongoose = require('mongoose');
const { Task, TaskPromptRecord } = require('./models');

test('legacy task numbers are reserved in creation order and concurrent creates get distinct numbers', async (t) => {
  const Counter = mongoose.models.KanbanTaskCounter;
  const rows = [{ _id: 'first' }, { _id: 'archived', archived: true }];
  let counter;
  const lean = (value) => ({ lean: async () => structuredClone(value) });
  t.mock.method(Counter, 'findById', () => lean(counter));
  t.mock.method(Counter, 'create', async (fields) => {
    if (counter) throw Object.assign(new Error('Counter exists.'), { code: 11000 });
    counter = fields;
  });
  t.mock.method(Counter, 'updateOne', async (query, update) => {
    if (query.lastNumber === counter.lastNumber && update.$unset) delete counter.backfill;
  });
  t.mock.method(Counter, 'findOneAndUpdate', async () => {
    if (counter.backfill) return null;
    counter.lastNumber += 1;
    return { ...counter };
  });
  t.mock.method(Task, 'find', () => ({
    sort(order) {
      assert.deepEqual(order, { createdAt: 1, _id: 1 });
      return { select: () => lean(rows.filter((row) => !row.taskNumber)) };
    },
  }));
  t.mock.method(Task, 'findOne', () => ({
    sort: () => ({ select: () => lean({ taskNumber: 4 }) }),
  }));
  t.mock.method(Task, 'bulkWrite', async (updates) => {
    for (const {
      updateOne: { filter, update },
    } of updates) {
      const row = rows.find(({ _id }) => _id === filter._id);
      if (row && !row.taskNumber) row.taskNumber = update.$set.taskNumber;
    }
  });
  async function numberNewTask() {
    const task = new Task({ projectId: 'project-a', title: 'New task', createdDate: '2026-11-24' });
    await Task.schema.s.hooks.execPre('save', task, [], {
      filter: ({ fn }) => fn.name === 'assignTaskNumber',
    });
    return task.taskNumber;
  }
  assert.deepEqual((await Promise.all([numberNewTask(), numberNewTask()])).sort(), [7, 8]);
  assert.deepEqual(
    rows.map(({ taskNumber }) => taskNumber),
    [5, 6],
  );
  rows.shift();
  await Task.ensureTaskNumbers('project-a');
  assert.equal(rows[0].taskNumber, 6);
  assert.equal(await numberNewTask(), 9);
});

test('task validation rejects invalid data and excludes client-controlled fields', () => {
  for (const value of [
    {},
    { title: ' ' },
    { title: 'Task', status: 'other' },
    { title: 'Task', dueDate: '2026-02-30' },
  ]) {
    assert.throws(() => taskFields(value), { status: 400 });
  }
  assert.throws(() => taskFields({ projectId: 'other' }, true), { status: 400 });
  const fields = taskFields({
    title: ' Task ',
    projectId: 'other',
    createdDate: '1900-01-01',
    context: 'fake',
    contextTool: '__proto__',
    contextUpdatedAt: 'fake',
    $set: {},
  });
  assert.equal(fields.title, 'Task');
  assert.equal(fields.projectId, undefined);
  assert.equal(fields.createdDate, undefined);
  assert.equal(fields.context, undefined);
  assert.equal(fields.contextTool, undefined);
  assert.equal(fields.contextUpdatedAt, undefined);
  assert.equal(taskFields({ title: 'Leap', dueDate: '2028-02-29' }).dueDate, '2028-02-29');
  assert.deepEqual(taskFields({ status: 'done' }, true), { status: 'done' });
});

test('AI tool names are trimmed and both schemas accept custom names', async () => {
  assert.deepEqual(promptRecordFields({ tool: '  Gemini  ' }, true), { tool: 'Gemini' });
  assert.deepEqual(promptRecordFields({ tool: null }, true), { tool: null });
  const maxLengthTool = 'x'.repeat(80);
  assert.deepEqual(promptRecordFields({ tool: maxLengthTool }, true), { tool: maxLengthTool });
  for (const tool of [42, 'x'.repeat(81), 'all', 'none', '__proto__']) {
    assert.throws(() => promptRecordFields({ tool }, true), { status: 400 });
  }
  const task = new Task({
    projectId: 'project-a',
    title: 'Demo',
    createdDate: '2026-11-27',
    contextTool: 'Gemini',
  });
  const record = new TaskPromptRecord({
    projectId: 'project-a',
    taskId: new mongoose.Types.ObjectId(),
    authorName: 'Reviewer',
    briefing: 'Try a second example.',
    tool: 'Gemini',
  });
  await Promise.all([task.validate(), record.validate()]);
});

test('deliverable URL validation permits web links and rejects executable URLs', () => {
  for (const url of [
    'javascript:alert(1)',
    'file:///tmp/a',
    'example.com',
    'https://user:password@example.com',
  ]) {
    assert.throws(() => deliverableLinks({ links: [{ url }] }), { status: 400 });
  }
  assert.deepEqual(deliverableLinks({ links: [{ url: 'https://example.com/demo', title: '' }] }), [
    { title: 'example.com', url: 'https://example.com/demo' },
  ]);
});

function models() {
  let sequence = 0;
  const groups = [];
  const matches = (record, query) =>
    Object.entries(query).every(([key, value]) => {
      if (key === '$or') return value.some((clause) => matches(record, clause));
      if (value && typeof value === 'object') {
        if ('$ne' in value) return record[key] !== value.$ne;
        if ('$in' in value) return value.$in.includes(record[key]);
        if ('$exists' in value) return Object.hasOwn(record, key) === value.$exists;
      }
      return record[key] === value;
    });
  const lean = (value) => ({ lean: async () => value });
  function projectRecords({ withTimestamps = false, defaults = {} } = {}) {
    const records = [];
    const model = {
      ensureTaskNumbers: async () => {},
      find: (query) => ({ sort: () => lean(records.filter((item) => matches(item, query))) }),
      create: async (fields) => {
        const task = {
          ...defaults,
          ...fields,
          _id: (++sequence).toString(16).padStart(24, '0'),
          ...(withTimestamps && { createdAt: new Date(), editedAt: null }),
        };
        records.push(task);
        return task;
      },
      findOne: (query) => lean(records.find((item) => matches(item, query))),
      findOneAndUpdate: async (query, update, options) => {
        const task = records.find((item) => matches(item, query));
        if (!task && options?.upsert)
          return model.create({ ...query, ...update.$setOnInsert, ...update.$set });
        if (task) {
          Object.assign(task, update.$set);
          if (update.$addToSet)
            task.taskIds = [...new Set([...(task.taskIds ?? []), update.$addToSet.taskIds])];
          if (update.$pull)
            task.taskIds = (task.taskIds ?? []).filter((id) => id !== update.$pull.taskIds);
        }
        return task;
      },
      findOneAndDelete: async (query) => {
        const index = records.findIndex((item) => matches(item, query));
        return index < 0 ? null : records.splice(index, 1)[0];
      },
      deleteMany: async (query) => {
        let deletedCount = 0;
        for (let index = records.length - 1; index >= 0; index -= 1) {
          if (matches(records[index], query)) {
            records.splice(index, 1);
            deletedCount += 1;
          }
        }
        return { deletedCount };
      },
    };
    return model;
  }
  return {
    Task: projectRecords({ defaults: { context: '', contextTool: null, contextUpdatedAt: null } }),
    TaskComment: projectRecords({ withTimestamps: true }),
    TaskPromptRecord: projectRecords({ withTimestamps: true }),
    Milestone: projectRecords(),
    Deliverable: {
      find: (query) => lean(groups.filter((item) => matches(item, query))),
      findOneAndUpdate: async (query, update) => {
        let group = groups.find((item) => matches(item, query));
        if (!group) {
          group = { ...query };
          groups.push(group);
        }
        Object.assign(group, update.$set);
        return group;
      },
    },
  };
}

test('HTTP CRUD, project scoping, context timestamps, deliverables, milestones and database errors', async (t) => {
  const app = express();
  app.use(express.json());
  const viewer = { _id: 'viewer-id', name: 'Calendar Viewer', email: 'viewer@example.com' };
  const member = { userId: viewer._id, name: viewer.name, email: viewer.email, role: 'owner' };
  const otherMember = {
    userId: 'other-id',
    name: 'Another Member',
    email: 'other@example.com',
    role: 'owner',
  };
  const authorMember = {
    userId: 'author-id',
    name: 'Prompt Author',
    email: 'author@example.com',
    role: 'developer',
  };
  const observerMember = {
    userId: 'observer-id',
    name: 'Project Observer',
    email: 'observer@example.com',
    role: 'observer',
  };
  const [alpha, beta, outside] = ['a'.repeat(24), 'b'.repeat(24), 'c'.repeat(24)];
  const projects = [
    { _id: alpha, name: 'Alpha', members: [member, otherMember, authorMember, observerMember] },
    { _id: beta, name: 'Beta', members: [member] },
    { _id: outside, name: 'Outside', members: [otherMember] },
  ];
  const visibleProjects = ({ $or }) =>
    projects.filter(({ members }) =>
      members.some((item) =>
        $or.some(
          (clause) =>
            item.userId === clause['members.userId'] || item.email === clause['members.email'],
        ),
      ),
    );
  const Project = {
    findById: async (id) => projects.find((item) => item._id === String(id)) || null,
    find: (query) => ({ sort: () => ({ lean: async () => visibleProjects(query) }) }),
    findOne: (query) => ({
      lean: async () => visibleProjects(query).find((item) => item._id === query._id),
    }),
  };
  app.use((req, res, next) => {
    if (req.headers.authorization === 'Bearer calendar-test') req.user = viewer;
    if (req.headers.authorization === 'Bearer teammate-test')
      req.user = { ...otherMember, _id: otherMember.userId };
    if (req.headers.authorization === 'Bearer author-test')
      req.user = { ...authorMember, _id: authorMember.userId };
    if (req.headers.authorization === 'Bearer observer-test')
      req.user = { ...observerMember, _id: observerMember.userId };
    next();
  });
  let ready = true;
  const kanbanModels = models();
  app.use(
    '/api/projects/:projectId',
    createKanbanRouter({ ...kanbanModels, Project, isReady: () => ready }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;
  async function request(project, path, method = 'GET', body, authenticated = true) {
    const projectKey = project === 'a' ? alpha : project === 'b' ? beta : project;
    const response = await fetch(`${base}/${projectKey}${path}`, {
      method,
      headers: {
        ...(authenticated && {
          Authorization: `Bearer ${authenticated === true ? 'calendar-test' : authenticated}`,
        }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && {
        body: JSON.stringify(body),
      }),
    });
    return {
      status: response.status,
      data: response.status === 204 ? null : await response.json(),
    };
  }
  assert.equal((await request('a', '/tasks', 'POST', { title: ' ' })).status, 400);
  const created = await request('a', '/tasks', 'POST', {
    title: 'Write tests',
    context: 'Prompt and results',
    contextTool: 'ChatGPT',
    contextUpdatedAt: '2000-01-01T00:00:00.000Z',
    projectId: 'b',
  });
  assert.equal(created.status, 201);
  const task = created.data;
  assert.equal(task.projectId, alpha);
  assert.equal(task.priority, null);
  assert.equal(
    (await request('a', '/tasks', 'POST', { title: 'Invalid priority', priority: 'urgent' }))
      .status,
    400,
  );
  assert.equal((await request('a', `/tasks/${task._id}`, 'PATCH', { priority: 3 })).status, 400);
  for (const priority of ['low', 'medium', 'high', null]) {
    assert.equal(
      (await request('a', `/tasks/${task._id}`, 'PATCH', { priority })).data.priority,
      priority,
    );
    assert.equal((await request('a', '/tasks')).data[0].priority, priority);
  }
  assert.equal(task.context, '');
  assert.equal(task.contextTool, null);
  assert.equal(task.contextUpdatedAt, null);
  assert.equal((await request('a', '/tasks')).data.length, 1);
  const taskPath = `/tasks/${task._id}`;
  const invalidArchive = await request('a', taskPath, 'PATCH', { archived: 'yes' });
  assert.equal(invalidArchive.status, 400);
  assert.equal(invalidArchive.data.error, 'Archived must be true or false.');
  const suppliedArchiveDate = '2000-01-01T00:00:00.000Z';
  assert.equal(
    (await request('a', taskPath, 'PATCH', { archivedAt: suppliedArchiveDate })).status,
    400,
  );
  const incompleteArchive = await request('a', taskPath, 'PATCH', { archived: true });
  assert.equal(incompleteArchive.status, 400);
  assert.equal(incompleteArchive.data.error, 'Only completed tasks can be archived.');
  assert.equal((await request('a', taskPath, 'PATCH', { status: 'done' })).data.status, 'done');
  const archiveStarted = Date.now();
  const archived = await request('a', taskPath, 'PATCH', {
    archived: true,
    archivedAt: suppliedArchiveDate,
  });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.archived, true);
  const archivedAt = Date.parse(archived.data.archivedAt);
  assert.ok(archivedAt >= archiveStarted && archivedAt <= Date.now());
  const archiveEdit = await request('a', taskPath, 'PATCH', { title: 'Edited while archived' });
  assert.equal(archiveEdit.data.archivedAt, archived.data.archivedAt);
  const repeatedArchive = await request('a', taskPath, 'PATCH', { archived: true });
  assert.equal(repeatedArchive.data.archivedAt, archived.data.archivedAt);
  assert.deepEqual((await request('a', '/tasks')).data, []);
  const restored = await request('a', taskPath, 'PATCH', { archived: false });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.archived, false);
  assert.equal(restored.data.archivedAt, null);
  assert.deepEqual((await request('a', '/tasks')).data, [restored.data]);
  assert.deepEqual((await request('b', '/tasks')).data, []);
  assert.equal(
    (await request('b', `/tasks/${task._id}`, 'PATCH', { title: 'Wrong project' })).status,
    404,
  );
  assert.equal((await request('b', `/tasks/${task._id}`, 'DELETE')).status, 404);
  const libraryPath = `${taskPath}/prompt-records`;
  const publishedMirrorRecord = await request('a', libraryPath, 'POST', {
    briefing: 'Prompt and results',
    tool: 'ChatGPT',
  });
  assert.equal(publishedMirrorRecord.status, 201);
  const publishedAt = publishedMirrorRecord.data.updatedAt ?? publishedMirrorRecord.data.createdAt;
  assert.ok(Number.isFinite(Date.parse(publishedAt)));
  for (const status of ['in-progress', 'review', 'done']) {
    const moved = await request('a', `/tasks/${task._id}`, 'PATCH', { status });
    assert.equal(moved.data.status, status);
    assert.equal(moved.data.context, 'Prompt and results');
    assert.equal(moved.data.contextTool, 'ChatGPT');
    assert.equal(moved.data.contextUpdatedAt, publishedAt);
  }
  const forgedMirror = {
    context: 'Forged prompt',
    contextTool: '__proto__',
    contextUpdatedAt: null,
  };
  const mirrorOnly = await request('a', taskPath, 'PATCH', forgedMirror);
  assert.equal(mirrorOnly.status, 400);
  assert.equal(mirrorOnly.data.error, 'No editable task fields supplied.');
  const updated = await request('a', taskPath, 'PATCH', { title: 'Updated', ...forgedMirror });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.title, 'Updated');
  assert.equal(updated.data.context, 'Prompt and results');
  assert.equal(updated.data.contextTool, 'ChatGPT');
  assert.equal(updated.data.contextUpdatedAt, publishedAt);
  const recordPath = `${libraryPath}/${publishedMirrorRecord.data.id}`;
  assert.equal(
    (await request('a', recordPath, 'PATCH', { briefing: 'Next prompt', tool: 'Gemini' })).status,
    200,
  );
  const [afterLibraryEdit] = (await request('a', '/tasks')).data;
  assert.equal(afterLibraryEdit.context, 'Next prompt');
  assert.equal(afterLibraryEdit.contextTool, 'Gemini');
  assert.equal((await request('a', recordPath, 'DELETE')).status, 204);
  const [afterLibraryDelete] = (await request('a', '/tasks')).data;
  assert.equal(afterLibraryDelete.context, '');
  assert.equal(afterLibraryDelete.contextTool, null);
  assert.equal(afterLibraryDelete.contextUpdatedAt, null);
  assert.equal((await request('a', '/tasks/not-an-id', 'DELETE')).status, 400);
  assert.equal((await request('a', '/deliverables')).data.length, 4);
  const links = [{ title: 'Demo build', url: 'https://example.com' }];
  assert.equal((await request('a', '/deliverables/demo', 'PUT', { links })).status, 200);
  assert.deepEqual(
    (await request('a', '/deliverables')).data.find((item) => item.type === 'demo').links,
    links,
  );
  assert.deepEqual(
    (await request('b', '/deliverables')).data.find((item) => item.type === 'demo').links,
    [],
  );
  assert.equal((await request('a', '/deliverables/unknown', 'PUT', { links })).status, 400);
  assert.equal(
    (await request('a', '/deliverables/demo', 'PUT', { links: [{ url: 'javascript:alert(1)' }] }))
      .status,
    400,
  );
  assert.equal((await request('a', '/milestones', 'POST', { title: ' ' })).status, 400);
  assert.equal(
    (await request('a', '/milestones', 'POST', { title: 'Release', targetDate: '2026-02-30' }))
      .status,
    400,
  );
  const milestone = await request('a', '/milestones', 'POST', {
    title: ' Release ',
    projectId: 'b',
  });
  assert.equal(milestone.status, 201);
  assert.deepEqual(milestone.data, {
    _id: milestone.data._id,
    title: 'Release',
    description: '',
    targetDate: null,
    projectId: alpha,
    status: 'incomplete',
    taskIds: [],
    linkedTasks: [],
    missingTaskCount: 0,
    definitionOfDone: '',
    requiresReview: true,
    reviewerId: null,
    reviewerNotes: '',
    completedAt: null,
    completedBy: null,
    achievedTaskIds: [],
    effectiveReviewer: null,
    canConfirm: false,
    canWithdraw: false,
  });
  const milestonePath = `/milestones/${milestone.data._id}`;
  assert.deepEqual((await request('b', '/milestones')).data.items, []);
  assert.equal((await request('b', milestonePath, 'PUT', { title: 'Wrong project' })).status, 404);
  assert.equal((await request('b', milestonePath, 'DELETE')).status, 404);
  const milestoneUpdate = await request('a', milestonePath, 'PUT', {
    title: 'First release',
    description: 'Ship the initial version',
    targetDate: '2028-02-29',
  });
  assert.equal(milestoneUpdate.status, 200);
  assert.equal(milestoneUpdate.data.targetDate, '2028-02-29');
  assert.deepEqual((await request('a', '/milestones')).data.items, [milestoneUpdate.data]);
  assert.equal((await request('a', milestonePath, 'DELETE')).status, 204);
  assert.deepEqual((await request('a', '/milestones')).data.items, []);
  assert.equal((await request('a', '/tasks')).data[0]._id, task._id);

  async function milestoneFixture(context, fields = {}) {
    const response = await request('a', '/milestones', 'POST', {
      title: 'Review checkpoint',
      taskIds: [task._id],
      ...fields,
    });
    assert.equal(response.status, 201);
    context.after(async () => {
      assert.equal((await request('a', `/milestones/${response.data._id}`, 'DELETE')).status, 204);
    });
    return response.data;
  }

  async function linkedTaskFixture(context, fields) {
    const linkedTask = await kanbanModels.Task.create({
      projectId: alpha,
      title: 'Linked work',
      ...fields,
    });
    context.after(() => kanbanModels.Task.findOneAndDelete({ _id: linkedTask._id }));
    return linkedTask;
  }

  const updateMilestone = (item, fields, token) =>
    request('a', `/milestones/${item._id}`, 'PUT', fields, token);
  const confirm = (item, token) => updateMilestone(item, { status: 'complete' }, token);
  const withdraw = (item, token) => updateMilestone(item, { status: 'incomplete' }, token);
  const readMilestone = async (item) =>
    (await request('a', '/milestones')).data.items.find(({ _id }) => _id === item._id);

  await t.test('task milestone links are idempotent and scoped to the project', async (context) => {
    const item = await milestoneFixture(context, { taskIds: [] });
    const second = await linkedTaskFixture(context, { status: 'todo' });
    const foreign = await linkedTaskFixture(context, { projectId: beta, status: 'todo' });
    const pathFor = (taskId) => `/milestones/${item._id}/tasks/${taskId}`;
    const setLink = (taskId, linked, token) =>
      request('a', pathFor(taskId), 'PATCH', { linked }, token);
    assert.equal((await setLink(task._id, true, 'observer-test')).status, 403);
    assert.equal((await setLink(foreign._id, true)).status, 404);
    assert.equal((await setLink(task._id, 'yes')).status, 400);
    assert.equal((await setLink(task._id, true)).status, 204);
    assert.equal((await setLink(task._id, true)).status, 204);
    assert.equal((await setLink(second._id, true)).status, 204);
    assert.deepEqual((await readMilestone(item)).taskIds, [task._id, second._id]);
    assert.equal((await setLink(task._id, false)).status, 204);
    assert.equal((await setLink(task._id, false)).status, 204);
    assert.deepEqual((await readMilestone(item)).taskIds, [second._id]);
    assert.equal((await request('b', pathFor(foreign._id), 'PATCH', { linked: true })).status, 404);
  });

  await t.test(
    'non-reviewer editor cannot confirm when a reviewer is assigned → 403',
    async (context) => {
      const item = await milestoneFixture(context, {
        requiresReview: false,
        reviewerId: viewer.email,
      });
      assert.equal((await confirm(item, 'teammate-test')).status, 403);
    },
  );

  await t.test('unfinished linked task blocks confirmation → 400', async (context) => {
    const unfinished = await linkedTaskFixture(context, { status: 'review' });
    const item = await milestoneFixture(context, {
      requiresReview: false,
      taskIds: [task._id, unfinished._id],
    });
    assert.equal((await confirm(item)).status, 400);
  });

  await t.test(
    'editor can confirm without tasks or a reviewer when review is optional',
    async (context) => {
      const item = await milestoneFixture(context, { taskIds: [], requiresReview: false });
      assert.equal(item.canConfirm, true);
      const response = await confirm(item);
      assert.equal(response.status, 200);
      assert.equal(response.data.status, 'complete');
      assert.deepEqual(response.data.achievedTaskIds, []);
    },
  );

  await t.test('zero linked tasks does not waive a required reviewer → 403', async (context) => {
    const item = await milestoneFixture(context, { taskIds: [] });
    assert.equal(item.canConfirm, false);
    assert.equal((await confirm(item)).status, 403);
  });

  await t.test('required review without a reviewer blocks confirmation → 403', async (context) => {
    const item = await milestoneFixture(context);
    assert.equal(item.effectiveReviewer, null);
    assert.equal(item.canConfirm, false);
    assert.equal((await confirm(item)).status, 403);
  });

  await t.test(
    'editor can confirm without a reviewer when review is optional and records the snapshot',
    async (context) => {
      const item = await milestoneFixture(context, { requiresReview: false });
      const response = await confirm(item);
      assert.equal(response.status, 200);
      assert.equal(response.data.status, 'complete');
      assert.ok(Number.isFinite(Date.parse(response.data.completedAt)));
      assert.equal(response.data.completedBy, viewer.email);
      assert.deepEqual(response.data.achievedTaskIds, [task._id]);
    },
  );

  await t.test('observer cannot be set as reviewer on creation or edit → 400', async (context) => {
    const item = await milestoneFixture(context);
    assert.equal(
      (
        await request('a', '/milestones', 'POST', {
          title: item.title,
          reviewerId: observerMember.email,
        })
      ).status,
      400,
    );
    assert.equal(
      (await updateMilestone(item, { title: item.title, reviewerId: observerMember.email })).status,
      400,
    );
  });

  await t.test('reviewer removed from the project cannot confirm → 403', async (context) => {
    const item = await milestoneFixture(context, { reviewerId: otherMember.email });
    const project = projects[0];
    const members = project.members;
    try {
      project.members = members.filter((member) => member !== otherMember);
      assert.equal((await readMilestone(item)).effectiveReviewer, null);
      assert.equal((await confirm(item, 'teammate-test')).status, 403);
      assert.equal((await confirm(item)).status, 403);
    } finally {
      project.members = members;
    }
  });

  await t.test('observer can list milestones but every write returns 403', async (context) => {
    const item = await milestoneFixture(context, { requiresReview: false });
    const observer = 'observer-test';
    const list = await request('a', '/milestones', 'GET', undefined, observer);
    assert.equal(list.status, 200);
    assert.equal(list.data.items[0]._id, item._id);
    assert.equal(list.data.items[0].canConfirm, false);
    assert.equal(
      (await request('a', '/milestones', 'POST', { title: item.title }, observer)).status,
      403,
    );
    assert.equal((await updateMilestone(item, { title: 'Observer edit' }, observer)).status, 403);
    assert.equal((await confirm(item, observer)).status, 403);
    assert.equal((await confirm(item)).status, 200);
    assert.equal((await withdraw(item, observer)).status, 403);
    assert.equal(
      (await request('a', `/milestones/${item._id}`, 'DELETE', undefined, observer)).status,
      403,
    );
  });

  await t.test(
    'an editor can assign themselves and confirm with reviewer notes',
    async (context) => {
      const item = await milestoneFixture(context, {
        reviewerId: ` ${viewer.email.toUpperCase()} `,
      });
      assert.equal(item.reviewerId, viewer.email);
      assert.equal(item.effectiveReviewer.id, viewer.email);
      assert.equal(item.canConfirm, true);
      const list = await request('a', '/milestones');
      assert.deepEqual(list.data.items, [item]);
      assert.deepEqual(
        list.data.reviewers.map(({ id }) => id),
        [viewer.email, otherMember.email, authorMember.email],
      );
      const response = await updateMilestone(item, {
        status: 'complete',
        reviewerNotes: 'Verified.',
      });
      assert.equal(response.status, 200);
      assert.equal(response.data.reviewerNotes, 'Verified.');
      assert.equal(response.data.canWithdraw, true);
    },
  );

  await t.test(
    'reviewer can withdraw and clear confirmation metadata and notes',
    async (context) => {
      const item = await milestoneFixture(context, { reviewerId: viewer.email });
      assert.equal(
        (await updateMilestone(item, { status: 'complete', reviewerNotes: 'Verified.' })).status,
        200,
      );
      const response = await withdraw(item);
      assert.equal(response.status, 200);
      assert.equal(response.data.status, 'incomplete');
      assert.equal(response.data.completedAt, null);
      assert.equal(response.data.completedBy, null);
      assert.deepEqual(response.data.achievedTaskIds, []);
      assert.equal(response.data.reviewerNotes, '');
      assert.equal(response.data.canConfirm, true);
    },
  );

  await t.test('non-reviewer editor cannot withdraw an assigned review → 403', async (context) => {
    const item = await milestoneFixture(context, { reviewerId: viewer.email });
    assert.equal((await confirm(item)).status, 200);
    assert.equal((await withdraw(item, 'teammate-test')).status, 403);
  });

  await t.test(
    'reviewer downgraded to observer loses confirmation eligibility → 403',
    async (context) => {
      const item = await milestoneFixture(context, { reviewerId: otherMember.email });
      const role = otherMember.role;
      try {
        otherMember.role = 'observer';
        const current = await readMilestone(item);
        assert.equal(current.effectiveReviewer, null);
        assert.equal(current.canConfirm, false);
        assert.equal((await confirm(item, 'teammate-test')).status, 403);
        assert.equal((await confirm(item)).status, 403);
      } finally {
        otherMember.role = role;
      }
    },
  );

  await t.test(
    'archived task that is not Done still blocks confirmation → 400',
    async (context) => {
      const archived = await linkedTaskFixture(context, { status: 'review', archived: true });
      const item = await milestoneFixture(context, {
        requiresReview: false,
        taskIds: [archived._id],
      });
      assert.equal(item.linkedTasks[0].archived, true);
      assert.equal(item.canConfirm, false);
      assert.equal((await confirm(item)).status, 400);
    },
  );

  await t.test(
    'archived Done task counts toward confirmation and exposes its due date and assignee',
    async (context) => {
      const archived = await linkedTaskFixture(context, {
        status: 'done',
        archived: true,
        dueDate: '2028-02-29',
        assigneeUserId: viewer.email,
      });
      const item = await milestoneFixture(context, {
        requiresReview: false,
        taskIds: [archived._id],
      });
      assert.equal(item.linkedTasks[0].dueDate, '2028-02-29');
      assert.equal(item.linkedTasks[0].assigneeUserId, viewer.email);
      assert.equal(item.canConfirm, true);
      assert.equal((await confirm(item)).status, 200);
    },
  );

  await t.test(
    'deleted link preserves the achieved snapshot and can be cleared by re-saving links',
    async (context) => {
      const removed = await linkedTaskFixture(context, { status: 'done' });
      const item = await milestoneFixture(context, {
        requiresReview: false,
        taskIds: [task._id, removed._id],
      });
      assert.equal((await confirm(item)).status, 200);
      await kanbanModels.Task.findOneAndDelete({ _id: removed._id });
      const current = await readMilestone(item);
      assert.equal(current.status, 'complete');
      assert.equal(current.missingTaskCount, 1);
      assert.deepEqual(current.taskIds, [task._id]);
      assert.deepEqual(current.achievedTaskIds, [task._id, removed._id]);
      assert.equal((await withdraw(item)).data.canConfirm, false);
      assert.equal((await confirm(item)).status, 400);
      const saved = await updateMilestone(item, { title: item.title, taskIds: current.taskIds });
      assert.equal(saved.status, 200);
      assert.equal(saved.data.missingTaskCount, 0);
      assert.equal(saved.data.canConfirm, true);
      assert.equal((await confirm(item)).status, 200);
    },
  );

  await t.test('legacy milestones retain their status and receive review defaults', async () => {
    const inserted = await kanbanModels.Milestone.create({
      projectId: alpha,
      title: 'Legacy checkpoint',
      status: 'complete',
    });
    try {
      const item = await readMilestone(inserted);
      assert.equal(item.status, 'complete');
      assert.equal(item.requiresReview, true);
      assert.equal(item.completedAt, null);
      assert.deepEqual(item.achievedTaskIds, []);
    } finally {
      await kanbanModels.Milestone.findOneAndDelete({ _id: inserted._id });
    }
  });

  await t.test('creation cannot set confirmation status → 400', async () => {
    assert.equal(
      (await request('a', '/milestones', 'POST', { title: 'New', status: 'complete' })).status,
      400,
    );
  });

  await t.test(
    'client cannot forge server-generated confirmation fields → 400',
    async (context) => {
      const item = await milestoneFixture(context, { requiresReview: false });
      for (const fields of [
        { completedBy: viewer.email },
        { achievedTaskIds: [] },
        { completedAt: null },
      ]) {
        assert.equal(
          (await request('a', '/milestones', 'POST', { title: 'New', ...fields })).status,
          400,
        );
        assert.equal((await updateMilestone(item, { status: 'complete', ...fields })).status, 400);
      }
    },
  );

  await t.test('confirmation cannot include milestone edits → 400', async (context) => {
    const item = await milestoneFixture(context, { requiresReview: false });
    assert.equal(
      (await updateMilestone(item, { status: 'complete', title: 'Edited' })).status,
      400,
    );
  });

  await t.test('reviewer notes over 2000 characters are rejected → 400', async (context) => {
    const item = await milestoneFixture(context, { requiresReview: false });
    assert.equal(
      (await updateMilestone(item, { status: 'complete', reviewerNotes: 'x'.repeat(2001) })).status,
      400,
    );
  });

  await t.test('requiresReview must be boolean → 400', async () => {
    assert.equal(
      (await request('a', '/milestones', 'POST', { title: 'New', requiresReview: 'false' })).status,
      400,
    );
  });

  await t.test('Definition of Done over 1000 characters is rejected → 400', async () => {
    assert.equal(
      (
        await request('a', '/milestones', 'POST', {
          title: 'New',
          definitionOfDone: 'x'.repeat(1001),
        })
      ).status,
      400,
    );
  });

  await t.test('an email outside the project cannot be set as reviewer → 400', async () => {
    assert.equal(
      (
        await request('a', '/milestones', 'POST', {
          title: 'New',
          reviewerId: 'outside@example.com',
        })
      ).status,
      400,
    );
  });

  const createLinkedMilestone = (title) =>
    request('a', '/milestones', 'POST', {
      title,
      requiresReview: false,
      taskIds: [task._id, task._id.toUpperCase()],
    });
  const firstLink = await createLinkedMilestone('First goal');
  const secondLink = await createLinkedMilestone('Second goal');
  assert.equal(firstLink.status, 201);
  assert.equal(secondLink.status, 201);
  assert.equal(
    (await request(alpha, '/milestones', 'GET', undefined, 'observer-test')).status,
    200,
  );
  assert.equal(
    (await request(alpha, '/milestones', 'POST', { title: 'Observer milestone' }, 'observer-test'))
      .status,
    403,
  );
  assert.equal(
    (
      await request(
        alpha,
        `/milestones/${firstLink.data._id}`,
        'PUT',
        { title: 'Observer edit' },
        'observer-test',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        alpha,
        `/milestones/${firstLink.data._id}`,
        'DELETE',
        undefined,
        'observer-test',
      )
    ).status,
    403,
  );
  assert.deepEqual(firstLink.data.taskIds, [task._id]);
  assert.equal(firstLink.data.linkedTasks[0].status, 'done');
  assert.equal(firstLink.data.status, 'incomplete');
  assert.equal(
    (
      await request('b', '/milestones', 'POST', {
        title: 'Wrong project task',
        taskIds: [task._id],
      })
    ).status,
    400,
  );
  const firstPath = `/milestones/${firstLink.data._id}`;
  const completed = await request('a', firstPath, 'PUT', { status: 'complete' });
  assert.equal(completed.status, 200);
  assert.ok(Number.isFinite(Date.parse(completed.data.completedAt)));
  assert.equal(completed.data.completedBy, viewer.email);
  assert.deepEqual(completed.data.achievedTaskIds, [task._id]);
  assert.equal(completed.data.status, 'complete');
  assert.equal(completed.data.title, 'First goal');
  assert.deepEqual(completed.data.taskIds, [task._id]);
  assert.equal((await request('a', '/tasks')).data[0].status, 'done');
  await request('a', taskPath, 'PATCH', { status: 'review' });
  const goals = (await request('a', '/milestones')).data.items;
  assert.deepEqual(
    goals.map((goal) => goal.linkedTasks[0].status),
    ['review', 'review'],
  );
  assert.deepEqual(
    goals.map((goal) => goal.status),
    ['complete', 'incomplete'],
  );
  const withdrawn = await request('a', firstPath, 'PUT', { status: 'incomplete' });
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.data.completedAt, null);
  assert.equal(withdrawn.data.completedBy, null);
  assert.deepEqual(withdrawn.data.achievedTaskIds, []);
  const unlinked = await request('a', firstPath, 'PUT', {
    title: 'First goal',
    taskIds: [],
  });
  assert.equal(unlinked.data.status, 'incomplete');
  assert.deepEqual(unlinked.data.linkedTasks, []);
  assert.deepEqual((await request('a', '/milestones')).data.items[1].taskIds, [task._id]);
  assert.equal((await request('a', '/tasks')).data[0]._id, task._id);
  assert.equal(
    (await request('a', firstPath, 'PUT', { title: 'First goal', taskIds: [task._id] })).status,
    200,
  );
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 204);
  assert.deepEqual(
    (await request('a', '/milestones')).data.items.map((goal) => goal.linkedTasks),
    [[], []],
  );
  assert.deepEqual((await request('a', '/tasks')).data, []);
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 404);
  async function createAssignedTask(project, title, assigneeUserId, fields = {}, auth = true) {
    return (await request(project, '/tasks', 'POST', { title, assigneeUserId, ...fields }, auth))
      .data;
  }
  const first = await createAssignedTask(alpha, 'My Alpha task', viewer.email);
  const second = await createAssignedTask(beta, 'My Beta task', viewer._id);
  assert.equal(first.assigneeUserId, viewer.email);
  assert.equal(second.assigneeUserId, viewer.email);
  const nameAssignment = await request(beta, '/tasks', 'POST', {
    title: 'Names are not assignee identifiers',
    assigneeUserId: viewer.name,
  });
  assert.equal(nameAssignment.status, 400);
  const other = await createAssignedTask(alpha, 'Someone else’s task', otherMember.email);
  const privateTask = await createAssignedTask(
    outside,
    'Outside project',
    otherMember.email,
    {},
    'teammate-test',
  );
  const emailCase = await createAssignedTask(alpha, 'Archived task', viewer.email.toUpperCase(), {
    archived: true,
  });
  assert.equal(emailCase.assigneeUserId, viewer.email);
  const calendar = (authenticated) =>
    request('personal-calendar', '/assigned-tasks', 'GET', undefined, authenticated);
  assert.equal((await calendar(false)).status, 401);
  assert.equal((await request(alpha, '/tasks', 'GET', undefined, false)).status, 401);
  assert.equal((await request(outside, '/tasks', 'GET', undefined, true)).status, 403);
  const schedule = await calendar(true);
  assert.equal(schedule.status, 200);
  assert.deepEqual(
    schedule.data.projects.map(({ id }) => id),
    [alpha, beta],
  );
  assert.deepEqual(
    schedule.data.tasks.map(({ _id }) => _id),
    [first._id, second._id],
  );
  const reassigned = await request(beta, `/tasks/${second._id}`, 'PATCH', {
    assigneeUserId: 'VIEWER@EXAMPLE.COM',
  });
  assert.equal(reassigned.status, 200);
  assert.equal(reassigned.data.assigneeUserId, viewer.email);
  const unassigned = await request(beta, `/tasks/${second._id}`, 'PATCH', { assigneeUserId: null });
  assert.equal(unassigned.status, 200);
  assert.equal(unassigned.data.assigneeUserId, null);
  const originalDueDate = first.dueDate;
  const calendarUpdate = await fetch(`${base}/${alpha}/assigned-tasks/${first._id}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer calendar-test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ dueDate: '2026-11-30' }),
  });
  assert.equal(calendarUpdate.status, 404);
  const refreshedSchedule = await calendar(true);
  assert.equal(refreshedSchedule.status, 200);
  assert.equal(
    refreshedSchedule.data.tasks.find(({ _id }) => _id === first._id).dueDate,
    originalDueDate,
  );

  await t.test(
    'task assignee choices require task visibility and expose only eligible names and emails',
    async () => {
      const path = '/task-assignees';
      assert.equal((await request(alpha, path, 'GET', undefined, false)).status, 401);
      assert.equal((await request(outside, path)).status, 403);
      const choices = await request(alpha, path, 'GET', undefined, 'observer-test');
      assert.equal(choices.status, 200);
      assert.deepEqual(
        choices.data,
        [member, otherMember, authorMember].map(({ email, name }) => ({ email, name })),
      );
      const priorRole = observerMember.role;
      observerMember.role = '';
      try {
        assert.equal((await request(alpha, path, 'GET', undefined, 'observer-test')).status, 403);
      } finally {
        observerMember.role = priorRole;
      }
    },
  );

  await t.test(
    'task creation and updates reject Observer assignments and allow recovery of existing assignments',
    async () => {
      const message = 'The assignee must have permission to work on project tasks.';
      const rejectedCreate = await request(alpha, '/tasks', 'POST', {
        title: 'Observer cannot be assigned',
        assigneeUserId: observerMember.email,
      });
      assert.equal(rejectedCreate.status, 400);
      assert.equal(rejectedCreate.data.error, message);

      const legacy = await kanbanModels.Task.create({
        projectId: alpha,
        title: 'Legacy Observer assignment',
        assigneeUserId: observerMember.email,
      });
      const path = `/tasks/${legacy._id}`;
      const edited = await request(alpha, path, 'PATCH', { title: 'Editable by owner' });
      assert.equal(edited.status, 200);
      assert.equal(edited.data.assigneeUserId, observerMember.email);
      const reassigned = await request(alpha, path, 'PATCH', {
        assigneeUserId: authorMember.email,
      });
      assert.equal(reassigned.status, 200);
      const rejectedUpdate = await request(alpha, path, 'PATCH', {
        assigneeUserId: observerMember.userId,
      });
      assert.equal(rejectedUpdate.status, 400);
      assert.equal(rejectedUpdate.data.error, message);
      const unassigned = await request(
        alpha,
        path,
        'PATCH',
        { assigneeUserId: null },
        'author-test',
      );
      assert.equal(unassigned.status, 200);
      assert.equal(unassigned.data.assigneeUserId, null);
      assert.equal((await request(alpha, path, 'DELETE')).status, 204);
    },
  );

  await t.test(
    'Kanban assignment follows task ownership and keeps assignees stored as email',
    async () => {
      const contributor = 'author-test';
      const created = await request(
        alpha,
        '/tasks',
        'POST',
        {
          title: 'Assignment permissions test',
          assigneeUserId: viewer._id,
        },
        contributor,
      );
      assert.equal(created.status, 201);
      assert.equal(created.data.assigneeUserId, viewer.email);
      const path = `/tasks/${created.data._id}`;
      const assign = (assigneeUserId, auth) =>
        request(alpha, path, 'PATCH', { assigneeUserId }, auth);

      const blocked = await assign(authorMember.email, contributor);
      assert.equal(blocked.status, 403);
      assert.match(blocked.data.error, /Only the current assignee/);
      assert.equal((await assign(observerMember.email, 'observer-test')).status, 403);

      otherMember.role = 'project manager';
      try {
        const managerAssignment = await assign(authorMember.email, 'teammate-test');
        assert.equal(managerAssignment.status, 200);
        assert.equal(managerAssignment.data.assigneeUserId, authorMember.email);
      } finally {
        otherMember.role = 'owner';
      }

      const ownToOther = await assign(viewer.email, contributor);
      assert.equal(ownToOther.status, 200);
      assert.equal(ownToOther.data.assigneeUserId, viewer.email);
      // The other owner can reassign a task they do not own individually.
      assert.equal((await assign(authorMember.email, 'teammate-test')).status, 200);
      const unassignedOwnTask = await assign(null, contributor);
      assert.equal(unassignedOwnTask.status, 200);
      assert.equal(unassignedOwnTask.data.assigneeUserId, null);
      assert.equal((await assign(authorMember.email, 'observer-test')).status, 403);
      const assignUnassigned = await assign(viewer.email, contributor);
      assert.equal(assignUnassigned.status, 200);
      assert.equal(assignUnassigned.data.assigneeUserId, viewer.email);
      assert.equal((await request(alpha, path, 'DELETE')).status, 204);
    },
  );

  const commentsPath = `/tasks/${first._id}/comments`;
  const anotherTaskPath = `/tasks/${other._id}/comments`;
  const outsiderPath = `/tasks/${privateTask._id}/comments`;
  assert.equal((await request(alpha, commentsPath, 'GET', undefined, false)).status, 401);
  assert.equal((await request(outside, outsiderPath, 'GET', undefined, true)).status, 404);
  assert.equal(
    (await request(outside, outsiderPath, 'POST', { text: 'No access' }, true)).status,
    404,
  );
  assert.equal((await request(beta, commentsPath, 'GET', undefined, true)).status, 404);
  assert.equal((await request(alpha, commentsPath, 'POST', { text: '   ' }, true)).status, 400);
  assert.equal(
    (
      await request(
        alpha,
        commentsPath,
        'POST',
        {
          text: '@Outside Member',
          mentions: [{ memberId: 'outside@example.com', start: 0 }],
        },
        true,
      )
    ).status,
    400,
  );
  const posted = await request(
    alpha,
    commentsPath,
    'POST',
    {
      text: '  Hi @Another Member!',
      authorName: 'Fake author',
      mentions: [{ memberId: otherMember.email, start: 5 }],
    },
    true,
  );
  assert.equal(posted.status, 201);
  assert.equal(posted.data.authorName, viewer.name);
  assert.ok(Date.parse(posted.data.createdAt));
  assert.deepEqual(posted.data.mentions, [
    { memberId: otherMember.email, name: otherMember.name, start: 3, end: 18 },
  ]);
  const reply = await request(alpha, commentsPath, 'POST', { text: 'Reply' }, 'teammate-test');
  assert.equal(reply.status, 201);
  const teammateThread = await request(alpha, commentsPath, 'GET', undefined, 'teammate-test');
  assert.deepEqual(
    teammateThread.data.comments.map(({ id, mine }) => [id, mine]),
    [
      [posted.data.id, false],
      [reply.data.id, true],
    ],
  );
  assert.deepEqual(teammateThread.data.comments[0].mentions, posted.data.mentions);
  assert.deepEqual(
    teammateThread.data.members.map(({ id }) => id),
    [viewer.email, otherMember.email, authorMember.email, observerMember.email],
  );
  assert.deepEqual(
    (await request(alpha, anotherTaskPath, 'GET', undefined, true)).data.comments,
    [],
  );
  const commentPath = `${commentsPath}/${posted.data.id}`;
  assert.equal(
    (await request(alpha, commentPath, 'PATCH', { text: 'Not mine' }, 'teammate-test')).status,
    404,
  );
  assert.equal((await request(alpha, commentPath, 'DELETE', undefined, 'author-test')).status, 404);
  const editedComment = await request(
    alpha,
    commentPath,
    'PATCH',
    { text: 'Updated comment' },
    true,
  );
  assert.equal(editedComment.status, 200);
  assert.equal(editedComment.data.text, 'Updated comment');
  assert.equal(editedComment.data.createdAt, posted.data.createdAt);
  assert.ok(Date.parse(editedComment.data.editedAt));
  assert.equal((await request(alpha, commentPath, 'DELETE', undefined, true)).status, 204);
  assert.deepEqual(
    (await request(alpha, commentsPath, 'GET', undefined, true)).data.comments.map(({ id }) => id),
    [reply.data.id],
  );

  await t.test('owners can delete former members’ comments but cannot edit them', async () => {
    const posted = await request(
      alpha,
      commentsPath,
      'POST',
      { text: 'Former member comment.' },
      'author-test',
    );
    assert.equal(posted.status, 201);
    assert.equal(posted.data.canDelete, true);
    const path = `${commentsPath}/${posted.data.id}`;
    const members = projects[0].members;
    const index = members.indexOf(authorMember);
    members.splice(index, 1);
    try {
      const ownerThread = await request(alpha, commentsPath);
      const comment = ownerThread.data.comments.find(({ id }) => id === posted.data.id);
      assert.equal(comment.mine, false);
      assert.equal(comment.canDelete, true);
      assert.equal(
        (await request(alpha, path, 'PATCH', { text: 'Not editable by owner' })).status,
        404,
      );
      assert.equal(
        (await request(alpha, `${anotherTaskPath}/${posted.data.id}`, 'DELETE')).status,
        404,
      );
      assert.equal((await request(alpha, path, 'DELETE')).status, 204);
    } finally {
      members.splice(index, 0, authorMember);
    }
  });

  await t.test('project managers can delete their own comments only', async () => {
    const priorRole = otherMember.role;
    otherMember.role = 'project manager';
    try {
      const thread = await request(alpha, commentsPath, 'GET', undefined, 'teammate-test');
      assert.equal(thread.data.comments.find(({ id }) => id === reply.data.id).canDelete, true);
      const otherComment = await request(alpha, commentsPath, 'POST', { text: 'Owner comment.' });
      assert.equal(otherComment.status, 201);
      const path = `${commentsPath}/${otherComment.data.id}`;
      const updatedThread = await request(alpha, commentsPath, 'GET', undefined, 'teammate-test');
      assert.equal(
        updatedThread.data.comments.find(({ id }) => id === otherComment.data.id).canDelete,
        false,
      );
      assert.equal((await request(alpha, path, 'DELETE', undefined, 'teammate-test')).status, 404);
      assert.equal((await request(alpha, path, 'DELETE')).status, 204);
      const ownComment = await request(
        alpha,
        commentsPath,
        'POST',
        { text: 'Manager comment.' },
        'teammate-test',
      );
      assert.equal(ownComment.status, 201);
      assert.equal(
        (
          await request(
            alpha,
            `${commentsPath}/${ownComment.data.id}`,
            'DELETE',
            undefined,
            'teammate-test',
          )
        ).status,
        204,
      );
    } finally {
      otherMember.role = priorRole;
    }
  });

  await t.test('Observers can post, edit, and delete their own comments', async () => {
    const auth = 'observer-test';
    const posted = await request(alpha, commentsPath, 'POST', { text: 'Observer comment.' }, auth);
    assert.equal(posted.status, 201);
    assert.equal(posted.data.mine, true);
    assert.equal(posted.data.canDelete, true);
    const path = `${commentsPath}/${posted.data.id}`;
    const edited = await request(alpha, path, 'PATCH', { text: 'Observer edit.' }, auth);
    assert.equal(edited.status, 200);
    assert.equal(edited.data.canDelete, true);
    assert.equal((await request(alpha, path, 'DELETE', undefined, auth)).status, 204);
  });

  const promptRecordsPath = `/tasks/${first._id}/prompt-records`;
  const currentBriefingPath = `/tasks/${first._id}/current-briefing`;
  await t.test('only current briefing editors can publish Library records', async () => {
    const contributor = 'author-test';
    const fields = { briefing: 'Ready to publish.' };
    const before = await request(alpha, promptRecordsPath, 'GET', undefined, contributor);
    assert.equal(before.data.canCreate, false);
    assert.equal(
      (await request(alpha, promptRecordsPath, 'POST', fields, contributor)).status,
      403,
    );
    assert.equal(
      (await request(alpha, `/tasks/${first._id}`, 'PATCH', { assigneeUserId: authorMember.email }))
        .status,
      200,
    );
    const after = await request(alpha, promptRecordsPath, 'GET', undefined, contributor);
    assert.equal(after.data.canCreate, true);
    const published = await request(alpha, promptRecordsPath, 'POST', fields, contributor);
    assert.equal(published.status, 201);
    assert.equal(
      (
        await request(
          alpha,
          `${promptRecordsPath}/${published.data.id}`,
          'DELETE',
          undefined,
          contributor,
        )
      ).status,
      204,
    );
  });
  const observerRecords = await request(
    alpha,
    promptRecordsPath,
    'GET',
    undefined,
    'observer-test',
  );
  assert.equal(observerRecords.status, 200);
  assert.equal(observerRecords.data.canCreate, false);
  assert.deepEqual(observerRecords.data.records, []);
  assert.equal(
    (
      await request(
        alpha,
        promptRecordsPath,
        'POST',
        {
          briefing: 'Observer briefing',
          outcome: 'worked',
        },
        'observer-test',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        alpha,
        promptRecordsPath,
        'POST',
        {
          briefing: '## Background\n\n## Constraints\n\n## Prompt Used',
        },
        'author-test',
      )
    ).status,
    400,
  );

  await t.test(
    'current briefing is shared with viewers, kept outside the Library, and counted as logged',
    async () => {
      const fields = {
        briefing: 'Current task briefing.',
        tool: 'Cursor',
        outcome: 'worked',
        note: 'Useful result.',
      };
      assert.equal(
        (await request(alpha, currentBriefingPath, 'PUT', fields, 'observer-test')).status,
        403,
      );
      assert.equal((await request(alpha, currentBriefingPath, 'PUT', fields)).status, 204);
      assert.equal(
        (await request(alpha, currentBriefingPath, 'PUT', { ...fields, note: 'Updated result.' }))
          .status,
        204,
      );
      const { data } = await request(alpha, promptRecordsPath, 'GET', undefined, 'observer-test');
      assert.deepEqual(data.records, []);
      assert.deepEqual(data.currentBriefing, { ...fields, note: 'Updated result.' });
      const stored = await kanbanModels.TaskPromptRecord.find({
        taskId: first._id,
        inLibrary: false,
      })
        .sort({})
        .lean();
      assert.equal(stored.length, 1);
      assert.equal(
        (await request(alpha, `${promptRecordsPath}/${stored[0]._id}`, 'DELETE')).status,
        404,
      );
      assert.equal(
        (await request(alpha, '/tasks')).data.find(({ _id }) => _id === first._id).context,
        'Current task briefing.',
      );
      assert.equal(
        (await request(alpha, currentBriefingPath, 'PUT', { briefing: null })).status,
        204,
      );
      assert.equal(
        (await request(alpha, '/tasks')).data.find(({ _id }) => _id === first._id).context,
        '',
      );
    },
  );

  await t.test(
    'a contributor can initialize the briefing when creating an unassigned task',
    async () => {
      const fields = { briefing: 'Initial briefing for an unassigned task.' };
      const created = await request(
        alpha,
        '/tasks',
        'POST',
        { title: 'Unassigned briefing task', initialBriefing: fields },
        'author-test',
      );
      assert.equal(created.status, 201);
      const taskPath = `/tasks/${created.data._id}`;
      const body = { ...fields, initialBriefingGrant: created.data.initialBriefingGrant };
      assert.equal(
        (await request(alpha, `${taskPath}/current-briefing`, 'PUT', fields, 'author-test')).status,
        403,
      );
      assert.equal(
        (
          await request(
            alpha,
            `${taskPath}/current-briefing`,
            'PUT',
            { ...body, briefing: 'Different briefing' },
            'author-test',
          )
        ).status,
        403,
      );
      assert.equal(
        (await request(alpha, `${taskPath}/current-briefing`, 'PUT', body, 'author-test')).status,
        204,
      );
      assert.equal(
        (await request(alpha, `${taskPath}/current-briefing`, 'PUT', body, 'author-test')).status,
        204,
      );
      const { data } = await request(
        alpha,
        `${taskPath}/prompt-records`,
        'GET',
        undefined,
        'author-test',
      );
      assert.equal(data.currentBriefing.briefing, fields.briefing);
      assert.deepEqual(data.records, []);
      assert.equal(data.canCreate, false);
      assert.equal(
        (await request(alpha, `${taskPath}/prompt-records`, 'POST', fields, 'author-test')).status,
        403,
      );
      assert.equal((await request(alpha, taskPath, 'DELETE')).status, 204);
    },
  );

  await t.test(
    'custom AI tool names survive prompt record creation, editing and reloading',
    async () => {
      const custom = await request(
        alpha,
        promptRecordsPath,
        'POST',
        {
          briefing: 'Test custom tool persistence.',
          tool: '  Gemini  ',
        },
        'author-test',
      );
      assert.equal(custom.status, 201);
      assert.equal(custom.data.tool, 'Gemini');
      const path = `${promptRecordsPath}/${custom.data.id}`;
      try {
        const saved = await request(
          alpha,
          path,
          'PATCH',
          { tool: 'Gemini Advanced' },
          'author-test',
        );
        assert.equal(saved.status, 200);
        const history = await request(alpha, promptRecordsPath, 'GET', undefined, 'author-test');
        assert.equal(history.data.records[0].tool, 'Gemini Advanced');
        const taskList = await request(alpha, '/tasks');
        assert.equal(
          taskList.data.find(({ _id }) => _id === first._id).contextTool,
          'Gemini Advanced',
        );
        assert.equal(
          (await request(alpha, path, 'PATCH', { tool: 'x'.repeat(81) }, 'author-test')).status,
          400,
        );
        assert.equal(
          (await request(alpha, path, 'PATCH', { tool: 'none' }, 'author-test')).status,
          400,
        );
      } finally {
        assert.equal((await request(alpha, path, 'DELETE', undefined, 'author-test')).status, 204);
      }
    },
  );

  const firstPromptRecord = await request(
    alpha,
    promptRecordsPath,
    'POST',
    {
      briefing:
        '## Background\n\nOriginal task context\n\n## Prompt Used\n\nGenerate an implementation outline.',
      tool: 'ChatGPT',
      outcome: 'partly',
      note: 'Needed a second pass.',
    },
    'author-test',
  );
  assert.equal(firstPromptRecord.status, 201);
  assert.equal(firstPromptRecord.data.authorName, authorMember.name);
  assert.equal(firstPromptRecord.data.canEdit, true);
  assert.match(firstPromptRecord.data.briefing, /Original task context/);
  assert.equal(firstPromptRecord.data.note, 'Needed a second pass.');
  assert.equal(
    (await request(alpha, currentBriefingPath, 'PUT', { briefing: 'Clear this on duplicate.' }))
      .status,
    204,
  );
  const duplicatePromptRecord = await request(alpha, promptRecordsPath, 'POST', {
    briefing: firstPromptRecord.data.briefing,
    tool: 'ChatGPT',
    outcome: 'partly',
    note: 'Needed a second pass.',
  });
  assert.equal(duplicatePromptRecord.status, 200);
  assert.equal(duplicatePromptRecord.data.id, firstPromptRecord.data.id);
  assert.equal((await request(alpha, promptRecordsPath)).data.currentBriefing, null);

  const firstPromptRecordPath = `${promptRecordsPath}/${firstPromptRecord.data.id}`;
  const editedPromptRecord = await request(
    alpha,
    firstPromptRecordPath,
    'PATCH',
    {
      briefing:
        '## Background\n\nUpdated context\n\n## Prompt Used\n\nGenerate a smaller implementation outline.',
      tool: 'Claude',
      outcome: 'worked',
      note: 'This version was usable.',
    },
    'author-test',
  );
  assert.equal(editedPromptRecord.status, 200);
  assert.match(editedPromptRecord.data.briefing, /Updated context/);
  assert.equal(editedPromptRecord.data.tool, 'Claude');
  assert.equal(editedPromptRecord.data.outcome, 'worked');
  assert.equal(editedPromptRecord.data.note, 'This version was usable.');
  assert.ok(Date.parse(editedPromptRecord.data.editedAt));

  const authorList = await request(alpha, promptRecordsPath, 'GET', undefined, 'author-test');
  assert.equal(authorList.data.canCreate, true);
  assert.deepEqual(
    authorList.data.records.map(({ id }) => id),
    [firstPromptRecord.data.id],
  );
  await t.test(
    'a downgraded author loses Library write access and the owner retains it',
    async () => {
      const contributor = 'author-test';
      const priorRole = authorMember.role;
      authorMember.role = 'observer';
      try {
        const records = await request(alpha, promptRecordsPath, 'GET', undefined, contributor);
        assert.equal(records.data.canCreate, false);
        assert.equal(records.data.records[0].mine, true);
        assert.equal(records.data.records[0].canEdit, false);
        assert.equal(
          (await request(alpha, firstPromptRecordPath, 'PATCH', { note: 'Blocked' }, contributor))
            .status,
          404,
        );
        assert.equal(
          (await request(alpha, firstPromptRecordPath, 'DELETE', undefined, contributor)).status,
          404,
        );
        const ownerEdit = await request(alpha, firstPromptRecordPath, 'PATCH', {
          note: 'Owner edit',
        });
        assert.equal(ownerEdit.status, 200);
        assert.equal(ownerEdit.data.mine, false);
        assert.equal(ownerEdit.data.canEdit, true);
      } finally {
        authorMember.role = priorRole;
      }
    },
  );
  assert.equal(
    (await request(alpha, firstPromptRecordPath, 'DELETE', undefined, 'author-test')).status,
    204,
  );

  const imported = await kanbanModels.TaskPromptRecord.create({
    projectId: alpha,
    taskId: first._id,
    authorId: null,
    authorName: 'Imported from task context',
    briefing: 'Imported legacy briefing.',
    tool: null,
    outcome: null,
  });
  const importedPath = `${promptRecordsPath}/${imported._id}`;
  assert.equal(
    (await request(alpha, importedPath, 'DELETE', undefined, 'author-test')).status,
    404,
  );
  assert.equal((await request(alpha, importedPath, 'DELETE', undefined, true)).status, 204);

  const ownerDeletesRecord = await request(
    alpha,
    promptRecordsPath,
    'POST',
    {
      briefing: 'Record for owner deletion.',
      tool: null,
      outcome: 'didnt_work',
    },
    'author-test',
  );
  assert.equal(ownerDeletesRecord.status, 201);
  const ownerList = await request(alpha, promptRecordsPath, 'GET', undefined, true);
  assert.equal(ownerList.data.records[0].canEdit, true);
  assert.equal(
    (
      await request(
        alpha,
        `${promptRecordsPath}/${ownerDeletesRecord.data.id}`,
        'DELETE',
        undefined,
        true,
      )
    ).status,
    204,
  );

  assert.equal(
    (await request(alpha, currentBriefingPath, 'PUT', { briefing: 'This is being published.' }))
      .status,
    204,
  );
  const published = await request(alpha, promptRecordsPath, 'POST', {
    briefing: 'This is being published.',
  });
  assert.equal(published.status, 201);
  assert.equal((await request(alpha, promptRecordsPath)).data.currentBriefing, null);

  const cascadedRecord = await request(
    alpha,
    promptRecordsPath,
    'POST',
    {
      briefing: 'This record should be removed with its task.',
      tool: 'Cursor',
      outcome: 'worked',
    },
    'author-test',
  );
  assert.equal(cascadedRecord.status, 201);
  assert.equal(
    (await request(alpha, currentBriefingPath, 'PUT', { briefing: 'Also deleted with the task.' }))
      .status,
    204,
  );
  await t.test('deleting a task deletes its comments and prompt records', async () => {
    const scope = { projectId: alpha, taskId: first._id };
    const unrelatedComment = await request(alpha, anotherTaskPath, 'POST', {
      text: 'Keep this comment.',
    });
    assert.equal(unrelatedComment.status, 201);
    assert.ok((await kanbanModels.TaskComment.find(scope).sort({}).lean()).length > 0);
    assert.equal((await request(alpha, `/tasks/${first._id}`, 'DELETE')).status, 204);
    assert.deepEqual(await kanbanModels.TaskPromptRecord.find(scope).sort({}).lean(), []);
    assert.deepEqual(await kanbanModels.TaskComment.find(scope).sort({}).lean(), []);
    const remainingComments = await request(alpha, anotherTaskPath);
    assert.deepEqual(
      remainingComments.data.comments.map(({ id }) => id),
      [unrelatedComment.data.id],
    );
  });

  await t.test(
    'database conflicts use a generic message while route conflicts keep their message',
    async (context) => {
      context.mock.method(kanbanModels.Task, 'create', async () => {
        throw Object.assign(new Error('E11000 duplicate key error collection: tasks'), {
          code: 11000,
        });
      });
      const duplicate = await request(alpha, '/tasks', 'POST', { title: 'Conflict' });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.data.error, 'Data changed while saving. Reload and try again.');

      context.mock.method(kanbanModels.Task, 'findOneAndUpdate', async () => null);
      const conflict = await request(alpha, `/tasks/${emailCase._id}`, 'PATCH', {
        archived: false,
      });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.data.error, 'Task archive status changed. Reload and try again.');
    },
  );

  await t.test('rejects an invalid project ID on the task list', async () => {
    const response = await request('invalid', '/tasks');
    assert.deepEqual(response, { status: 400, data: { error: 'Invalid project ID.' } });
  });

  await t.test('returns 404 for a well-formed project ID that does not exist', async () => {
    const response = await request('f'.repeat(24), '/tasks');
    assert.deepEqual(response, { status: 404, data: { error: 'Project not found.' } });
  });

  for (const [resource, method, path, error] of [
    ['task', 'PATCH', '/tasks/invalid', 'Invalid task ID.'],
    ['milestone', 'DELETE', '/milestones/invalid', 'Invalid milestone ID.'],
    ['comment', 'DELETE', `${anotherTaskPath}/invalid`, 'Invalid comment ID.'],
    [
      'prompt record',
      'DELETE',
      `/tasks/${other._id}/prompt-records/invalid`,
      'Invalid prompt record ID.',
    ],
  ]) {
    await t.test(`rejects a malformed ${resource} ID`, async () => {
      assert.deepEqual(await request(alpha, path, method), { status: 400, data: { error } });
    });
  }

  await t.test('comment lookup returns 404 for a malformed project ID', async () => {
    const response = await request('invalid', anotherTaskPath);
    assert.deepEqual(response, { status: 404, data: { error: 'Project not found.' } });
  });

  await t.test(
    'a project member cannot fetch a task’s comments under a different project',
    async () => {
      const response = await request(beta, anotherTaskPath);
      assert.deepEqual(response, {
        status: 404,
        data: { error: 'Task not found in this project.' },
      });
    },
  );

  await t.test('rejects overlapping mentions in a comment', async () => {
    const mention = { memberId: member.email, start: 0 };
    const response = await request(alpha, anotherTaskPath, 'POST', {
      text: `@${member.name}`,
      mentions: [mention, mention],
    });
    assert.deepEqual(response, {
      status: 400,
      data: { error: 'Comment mentions cannot overlap.' },
    });
  });

  await t.test(
    'editing a comment returns 404 if it disappears before the write',
    async (context) => {
      const createdComment = await request(alpha, anotherTaskPath, 'POST', { text: 'Original.' });
      assert.equal(createdComment.status, 201);
      const removeComment = kanbanModels.TaskComment.findOneAndDelete;
      context.mock.method(kanbanModels.TaskComment, 'findOneAndUpdate', async (query) => {
        await removeComment(query);
        return null;
      });

      const response = await request(
        alpha,
        `${anotherTaskPath}/${createdComment.data.id}`,
        'PATCH',
        {
          text: 'Revised.',
        },
      );
      assert.deepEqual(response, {
        status: 404,
        data: { error: 'Editable comment not found.' },
      });
    },
  );

  await t.test('task creation rejects an assignee outside the project', async () => {
    const response = await request(alpha, '/tasks', 'POST', {
      title: 'Invalid assignment',
      assigneeUserId: 'nonmember@example.com',
    });
    assert.deepEqual(response, {
      status: 400,
      data: { error: 'The assignee must be a registered member of this project.' },
    });
  });

  await t.test(
    'reassignment returns 409 without overwriting a concurrent reassignment',
    async (context) => {
      const task = await kanbanModels.Task.create({
        projectId: alpha,
        title: 'Concurrent assignment',
        assigneeUserId: member.email,
      });
      const updateTask = kanbanModels.Task.findOneAndUpdate;
      context.mock.method(kanbanModels.Task, 'findOneAndUpdate', async (query, update, options) => {
        await updateTask(
          { _id: task._id, projectId: alpha },
          {
            $set: { assigneeUserId: authorMember.email },
          },
        );
        return updateTask(query, update, options);
      });

      const response = await request(alpha, `/tasks/${task._id}`, 'PATCH', {
        assigneeUserId: otherMember.email,
      });
      assert.deepEqual(response, {
        status: 409,
        data: {
          error:
            'The task has changed or is no longer available to you. Refresh the board and try again.',
        },
      });
      const stored = await kanbanModels.Task.findOne({ _id: task._id }).lean();
      assert.equal(stored.assigneeUserId, authorMember.email);
    },
  );

  await t.test(
    'a Mongoose validation error returns 400 with the validation message',
    async (context) => {
      const failure = new mongoose.Error.ValidationError();
      failure.addError(
        'title',
        new mongoose.Error.ValidatorError({ message: 'Title is required.' }),
      );
      context.mock.method(kanbanModels.Task, 'create', async () => {
        throw failure;
      });

      const response = await request(alpha, '/tasks', 'POST', { title: 'Contract test' });
      assert.deepEqual(response, { status: 400, data: { error: failure.message } });
    },
  );

  await t.test(
    'an unexpected project lookup failure returns 500 without database details',
    async (context) => {
      context.mock.method(Project, 'findById', async () => {
        throw new Error('Internal project storage failure');
      });

      const response = await request(alpha, '/tasks');
      assert.deepEqual(response, {
        status: 500,
        data: { error: 'Could not save or load Kanban data. Please try again.' },
      });
    },
  );

  ready = false;
  assert.equal((await request('a', '/tasks')).status, 503);
  assert.equal((await request('a', '/milestones')).status, 503);
});
