const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createKanbanRouter = require('./router');
const { taskFields, deliverableLinks } = require('./validation');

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
    contextUpdatedAt: 'fake',
    $set: {},
  });
  assert.equal(fields.title, 'Task');
  assert.equal(fields.projectId, undefined);
  assert.equal(fields.createdDate, undefined);
  assert.equal(fields.contextUpdatedAt, undefined);
  assert.equal(taskFields({ title: 'Leap', dueDate: '2028-02-29' }).dueDate, '2028-02-29');
  assert.deepEqual(taskFields({ status: 'done' }, true), { status: 'done' });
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

// HTTP contract tests with in-memory model doubles: no real team data is read or changed.
function models() {
  let sequence = 0;
  const groups = [];
  const matches = (record, query) =>
    Object.entries(query).every(([key, value]) => {
      if (key === '$or') return value.some((clause) => matches(record, clause));
      if (value && typeof value === 'object') {
        if ('$ne' in value) return record[key] !== value.$ne;
        if ('$in' in value) return value.$in.includes(record[key]);
      }
      return record[key] === value;
    });
  const lean = (value) => ({ lean: async () => value });
  function projectRecords() {
    const records = [];
    return {
      find: (query) => ({ sort: () => lean(records.filter((item) => matches(item, query))) }),
      create: async (fields) => {
        const task = { ...fields, _id: (++sequence).toString(16).padStart(24, '0') };
        records.push(task);
        return task;
      },
      findOne: (query) => lean(records.find((item) => matches(item, query))),
      findOneAndUpdate: async (query, update) => {
        const task = records.find((item) => matches(item, query));
        if (task) Object.assign(task, update.$set);
        return task;
      },
      findOneAndDelete: async (query) => {
        const index = records.findIndex((item) => matches(item, query));
        return index < 0 ? null : records.splice(index, 1)[0];
      },
    };
  }
  return {
    Task: projectRecords(),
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
  const member = { userId: viewer._id, name: viewer.name, email: viewer.email };
  const otherMember = { userId: 'other-id', name: 'Another Member', email: 'other@example.com' };
  const projects = [
    { _id: 'a'.repeat(24), name: 'Alpha', members: [member, otherMember] },
    { _id: 'b'.repeat(24), name: 'Beta', members: [member] },
    { _id: 'c'.repeat(24), name: 'Outside', members: [otherMember] },
  ];
  const visibleProjects = ({ $or }) => projects.filter(({ members }) => members.some((item) =>
    $or.some((clause) => item.userId === clause['members.userId'] || item.email === clause['members.email']),
  ));
  const Project = {
    find: (query) => ({ sort: () => ({ lean: async () => visibleProjects(query) }) }),
    findOne: (query) => ({ lean: async () => visibleProjects(query).find((item) => item._id === query._id) }),
  };
  app.use((req, res, next) => {
    if (req.headers.authorization === 'Bearer calendar-test') req.user = viewer;
    next();
  });
  let ready = true;
  app.use('/api/projects/:projectId', createKanbanRouter({ ...models(), Project, isReady: () => ready }));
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
  async function request(project, path, method = 'GET', body, authenticated = false) {
    const response = await fetch(`${base}/${project}${path}`, {
      method,
      headers: {
        ...(authenticated && { Authorization: 'Bearer calendar-test' }),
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
    projectId: 'b',
  });
  assert.equal(created.status, 201);
  const task = created.data;
  assert.equal(task.projectId, 'a');
  assert.ok(task.contextUpdatedAt);
  assert.equal((await request('a', '/tasks')).data.length, 1);
  const taskPath = `/tasks/${task._id}`;
  const invalidArchive = await request('a', taskPath, 'PATCH', { archived: 'yes' });
  assert.equal(invalidArchive.status, 400);
  assert.equal(invalidArchive.data.error, 'Archived must be true or false.');
  const suppliedArchiveDate = '2000-01-01T00:00:00.000Z';
  assert.equal((await request('a', taskPath, 'PATCH', { archivedAt: suppliedArchiveDate })).status, 400);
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
  for (const status of ['in-progress', 'review', 'done']) {
    const moved = await request('a', `/tasks/${task._id}`, 'PATCH', { status });
    assert.equal(moved.data.status, status);
    assert.equal(moved.data.context, 'Prompt and results');
    assert.equal(moved.data.contextUpdatedAt, task.contextUpdatedAt);
  }
  const updated = await request('a', `/tasks/${task._id}`, 'PATCH', {
    title: 'Updated',
    context: 'Next prompt',
  });
  assert.equal(updated.data.title, 'Updated');
  assert.equal(updated.data.context, 'Next prompt');
  assert.ok(new Date(updated.data.contextUpdatedAt) >= new Date(task.contextUpdatedAt));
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
    (await request('a', '/milestones', 'POST', { title: 'Release', targetDate: '2026-02-30' })).status,
    400,
  );
  const milestone = await request('a', '/milestones', 'POST', {
    title: ' Release ',
    projectId: 'b',
    status: 'complete',
  });
  assert.equal(milestone.status, 201);
  assert.deepEqual(milestone.data, {
    _id: milestone.data._id,
    title: 'Release',
    description: '',
    targetDate: null,
    projectId: 'a',
    status: 'incomplete',
    taskIds: [],
    linkedTasks: [],
  });
  const milestonePath = `/milestones/${milestone.data._id}`;
  assert.deepEqual((await request('b', '/milestones')).data, []);
  assert.equal((await request('b', milestonePath, 'PUT', { title: 'Wrong project' })).status, 404);
  assert.equal((await request('b', milestonePath, 'DELETE')).status, 404);
  const milestoneUpdate = await request('a', milestonePath, 'PUT', {
    title: 'First release',
    description: 'Ship the initial version',
    targetDate: '2028-02-29',
  });
  assert.equal(milestoneUpdate.status, 200);
  assert.equal(milestoneUpdate.data.targetDate, '2028-02-29');
  assert.deepEqual((await request('a', '/milestones')).data, [milestoneUpdate.data]);
  assert.equal((await request('a', milestonePath, 'DELETE')).status, 204);
  assert.deepEqual((await request('a', '/milestones')).data, []);
  assert.equal((await request('a', '/tasks')).data[0]._id, task._id);
  const createLinkedMilestone = (title) =>
    request('a', '/milestones', 'POST', { title, taskIds: [task._id, task._id.toUpperCase()] });
  const firstLink = await createLinkedMilestone('First goal');
  const secondLink = await createLinkedMilestone('Second goal');
  assert.equal(firstLink.status, 201);
  assert.equal(secondLink.status, 201);
  assert.deepEqual(firstLink.data.taskIds, [task._id]);
  assert.equal(firstLink.data.linkedTasks[0].status, 'done');
  assert.equal(firstLink.data.status, 'incomplete');
  assert.equal(
    (await request('b', '/milestones', 'POST', { title: 'Wrong project task', taskIds: [task._id] })).status,
    400,
  );
  const firstPath = `/milestones/${firstLink.data._id}`;
  const completed = await request('a', firstPath, 'PUT', { status: 'complete' });
  assert.equal(completed.data.status, 'complete');
  assert.equal(completed.data.title, 'First goal');
  assert.deepEqual(completed.data.taskIds, [task._id]);
  assert.equal((await request('a', '/tasks')).data[0].status, 'done');
  await request('a', taskPath, 'PATCH', { status: 'review' });
  const goals = (await request('a', '/milestones')).data;
  assert.deepEqual(goals.map((goal) => goal.linkedTasks[0].status), ['review', 'review']);
  assert.deepEqual(goals.map((goal) => goal.status), ['complete', 'incomplete']);
  const unlinked = await request('a', firstPath, 'PUT', {
    title: 'First goal',
    status: 'incomplete',
    taskIds: [],
  });
  assert.equal(unlinked.data.status, 'incomplete');
  assert.deepEqual(unlinked.data.linkedTasks, []);
  assert.deepEqual((await request('a', '/milestones')).data[1].taskIds, [task._id]);
  assert.equal((await request('a', '/tasks')).data[0]._id, task._id);
  assert.equal(
    (await request('a', firstPath, 'PUT', { title: 'First goal', taskIds: [task._id] })).status,
    200,
  );
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 204);
  assert.deepEqual((await request('a', '/milestones')).data.map((goal) => goal.linkedTasks), [[], []]);
  assert.deepEqual((await request('a', '/tasks')).data, []);
  assert.equal((await request('a', `/tasks/${task._id}`, 'DELETE')).status, 404);
  const [alpha, beta, outside] = projects.map(({ _id }) => _id);
  async function createAssignedTask(project, title, assigneeUserId, fields = {}) {
    return (await request(project, '/tasks', 'POST', { title, assigneeUserId, ...fields })).data;
  }
  const first = await createAssignedTask(alpha, 'My Alpha task', viewer.email);
  const second = await createAssignedTask(beta, 'My Beta task', viewer._id);
  const legacy = await createAssignedTask(beta, 'My legacy task', viewer.name);
  const other = await createAssignedTask(alpha, 'Someone else’s task', otherMember.email);
  const privateTask = await createAssignedTask(outside, 'Outside project', viewer.email);
  await createAssignedTask(alpha, 'Archived task', viewer.email, { archived: true });
  const calendar = (authenticated) => request('personal-calendar', '/assigned-tasks', 'GET', undefined, authenticated);
  assert.equal((await calendar(false)).status, 401);
  const schedule = await calendar(true);
  assert.equal(schedule.status, 200);
  assert.deepEqual(schedule.data.projects.map(({ id }) => id), [alpha, beta]);
  assert.deepEqual(schedule.data.tasks.map(({ _id }) => _id), [first._id, second._id, legacy._id]);
  const changeDueDate = (id, item, authenticated = true) =>
    request(id, `/assigned-tasks/${item._id}`, 'PATCH', { dueDate: '2026-11-30' }, authenticated);
  assert.equal((await changeDueDate(alpha, first, false)).status, 401);
  assert.equal((await changeDueDate(outside, privateTask)).status, 404);
  assert.equal((await changeDueDate(alpha, other)).status, 404);
  const rescheduled = await changeDueDate(alpha, first);
  assert.equal(rescheduled.status, 200);
  assert.equal(rescheduled.data.assignedToViewer, true);
  assert.equal((await calendar(true)).data.tasks[0].dueDate, '2026-11-30');
  ready = false;
  assert.equal((await request('a', '/tasks')).status, 503);
  assert.equal((await request('a', '/milestones')).status, 503);
});
