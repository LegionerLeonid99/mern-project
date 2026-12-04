// HTTP permission matrix for the Kanban API. The expected statuses are independent of the role table.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createKanbanRouter = require('./router');

const roles = [
  { label: 'Owner', role: 'owner', key: 'owner' },
  { label: 'Project Manager', role: 'project manager', key: 'manager' },
  { label: 'Contributor', role: 'junior developer', key: 'contributor' },
  { label: 'Observer', role: 'observer', key: 'observer' },
  { label: 'Signed-in non-member', role: null, key: 'outsider' },
];

const objectId = (number) => number.toString(16).padStart(24, '0');
const projectId = objectId(1);
const secondProjectId = objectId(2);
const privateProjectId = objectId(3);
const ownTask = objectId(10);
const otherTask = objectId(11);
const unassignedTask = objectId(12);
const ownDoneTask = objectId(13);
const otherDoneTask = objectId(14);
const secondProjectTask = objectId(15);
const archivedTask = objectId(16);
const privateTask = objectId(17);
const legacyOwnTask = objectId(18);
const otherComment = objectId(20);
const otherLibraryRecord = objectId(21);
const milestone = objectId(22);
const email = (key) => `${key}@example.com`;
const otherEmail = email('teammate');
const observerEmail = email('observer');
const briefing = { briefing: 'Check the local calendar date before publishing.' };

// These 404s deliberately conceal a record or project the viewer cannot access.
const DENIED_AS_NOT_FOUND = 404;

// Status columns follow the role order above. Requests without a body use undefined.
const actions = [
  ['List tasks', 'GET', '/tasks', undefined, [200, 200, 200, 200, 403]],
  ['Create task', 'POST', '/tasks', { title: 'New task' }, [201, 201, 201, 403, 403]],
  [
    'Create a task assigned to another eligible member',
    'POST',
    '/tasks',
    { title: 'New task', assigneeUserId: otherEmail },
    [201, 201, 201, 403, 403],
  ],
  ['Edit own task', 'PATCH', `/tasks/${ownTask}`, { title: 'Edited' }, [200, 200, 200, 403, 403]],
  [
    'Edit another member’s task',
    'PATCH',
    `/tasks/${otherTask}`,
    { title: 'Edited' },
    [200, 200, 403, 403, 403],
  ],
  [
    'Edit unassigned task',
    'PATCH',
    `/tasks/${unassignedTask}`,
    { title: 'Edited' },
    [200, 200, 403, 403, 403],
  ],
  ['Move own task', 'PATCH', `/tasks/${ownTask}`, { status: 'review' }, [200, 200, 200, 403, 403]],
  [
    'Move another member’s task',
    'PATCH',
    `/tasks/${otherTask}`,
    { status: 'review' },
    [200, 200, 403, 403, 403],
  ],
  [
    'Reassign own task',
    'PATCH',
    `/tasks/${ownTask}`,
    { assigneeUserId: otherEmail },
    [200, 200, 200, 403, 403],
  ],
  [
    'Reassign own task stored with a legacy user ID',
    'PATCH',
    `/tasks/${legacyOwnTask}`,
    { assigneeUserId: otherEmail },
    [200, 200, 200, 403, 403],
  ],
  [
    'Assign unassigned task',
    'PATCH',
    `/tasks/${unassignedTask}`,
    { assigneeUserId: otherEmail },
    [200, 200, 200, 403, 403],
  ],
  [
    'Reassign another member’s task',
    'PATCH',
    `/tasks/${otherTask}`,
    { assigneeUserId: email('contributor') },
    [200, 200, 403, 403, 403],
  ],
  [
    'Assign own task to an Observer',
    'PATCH',
    `/tasks/${ownTask}`,
    { assigneeUserId: observerEmail },
    [400, 400, 400, 403, 403],
  ],
  [
    'Create a task assigned to an Observer',
    'POST',
    '/tasks',
    { title: 'New task', assigneeUserId: observerEmail },
    [400, 400, 400, 403, 403],
  ],
  ['Delete own task', 'DELETE', `/tasks/${ownTask}`, undefined, [204, 204, 204, 403, 403]],
  [
    'Delete another member’s task',
    'DELETE',
    `/tasks/${otherTask}`,
    undefined,
    [204, 204, DENIED_AS_NOT_FOUND, 403, 403],
  ],
  [
    'Archive own Done task',
    'PATCH',
    `/tasks/${ownDoneTask}`,
    { archived: true },
    [200, 200, 200, 403, 403],
  ],
  [
    'Archive another member’s Done task',
    'PATCH',
    `/tasks/${otherDoneTask}`,
    { archived: true },
    [200, 200, 403, 403, 403],
  ],
  [
    'Post a comment',
    'POST',
    `/tasks/${otherTask}/comments`,
    { text: 'A comment.' },
    [201, 201, 201, 201, DENIED_AS_NOT_FOUND],
  ],
  [
    'Delete another member’s comment',
    'DELETE',
    `/tasks/${otherTask}/comments/${otherComment}`,
    undefined,
    [204, DENIED_AS_NOT_FOUND, DENIED_AS_NOT_FOUND, DENIED_AS_NOT_FOUND, DENIED_AS_NOT_FOUND],
  ],
  [
    'Save own task’s current briefing',
    'PUT',
    `/tasks/${ownTask}/current-briefing`,
    briefing,
    [204, 204, 204, 403, 403],
  ],
  [
    'Save another member’s current briefing',
    'PUT',
    `/tasks/${otherTask}/current-briefing`,
    briefing,
    [204, 204, 403, 403, 403],
  ],
  [
    'Publish on own task',
    'POST',
    `/tasks/${ownTask}/prompt-records`,
    briefing,
    [201, 201, 201, 403, 403],
  ],
  [
    'Publish on another member’s task',
    'POST',
    `/tasks/${otherTask}/prompt-records`,
    briefing,
    [201, 201, 403, 403, 403],
  ],
  [
    'Edit another author’s Library record',
    'PATCH',
    `/tasks/${otherTask}/prompt-records/${otherLibraryRecord}`,
    { note: 'Edited note.' },
    [200, DENIED_AS_NOT_FOUND, DENIED_AS_NOT_FOUND, DENIED_AS_NOT_FOUND, 403],
  ],
  ['Create milestone', 'POST', '/milestones', { title: 'Release' }, [201, 201, 201, 403, 403]],
  ['Delete milestone', 'DELETE', `/milestones/${milestone}`, undefined, [204, 204, 204, 403, 403]],
  [
    'Update deliverables',
    'PUT',
    '/deliverables/demo',
    { links: [{ url: 'https://example.com/demo' }] },
    [200, 200, 200, 403, 403],
  ],
  [
    'List only own Personal Calendar tasks',
    'GET',
    '/assigned-tasks',
    undefined,
    [200, 200, 200, 200, 200],
  ],
];

function member({ key, label, role }) {
  return { userId: key, email: email(key), name: label, role };
}

function fixtures(viewer) {
  const members = roles.filter(({ role }) => role).map(member);
  members.push(member({ key: 'teammate', label: 'Teammate', role: 'member' }));
  const assignedToViewer = email(viewer.key);
  const task = (_id, assigneeUserId, fields = {}) => ({
    _id,
    projectId,
    assigneeUserId,
    title: `Task ${_id}`,
    status: 'todo',
    ...fields,
  });
  return {
    projects: [
      { _id: projectId, name: 'Alpha', members },
      { _id: secondProjectId, name: 'Beta', members },
      { _id: privateProjectId, name: 'Private', members: [members.at(-1)] },
    ],
    tasks: [
      task(ownTask, assignedToViewer),
      task(otherTask, otherEmail),
      task(unassignedTask, null),
      task(ownDoneTask, assignedToViewer, { status: 'done' }),
      task(otherDoneTask, otherEmail, { status: 'done' }),
      task(secondProjectTask, viewer.key, { projectId: secondProjectId }),
      task(archivedTask, assignedToViewer, { archived: true }),
      task(privateTask, assignedToViewer, { projectId: privateProjectId }),
      task(legacyOwnTask, viewer.key),
    ],
    comments: [
      {
        _id: otherComment,
        projectId,
        taskId: otherTask,
        authorId: 'teammate',
        authorName: 'Teammate',
        text: 'A comment.',
        mentions: [],
      },
    ],
    promptRecords: [
      {
        _id: otherLibraryRecord,
        projectId,
        taskId: otherTask,
        authorId: 'teammate',
        authorName: 'Teammate',
        briefing: 'Published briefing.',
        createdAt: new Date(0),
      },
    ],
    milestones: [{ _id: milestone, projectId, title: 'Release', taskIds: [] }],
    deliverables: [],
  };
}

function matches(record, query) {
  return Object.entries(query).every(([field, criterion]) => {
    if (field === '$or') return criterion.some((clause) => matches(record, clause));
    if (field.startsWith('members.')) {
      return record.members.some((member) => member[field.slice(8)] === criterion);
    }
    if (criterion && typeof criterion === 'object') {
      if ('$in' in criterion) return criterion.$in.includes(record[field]);
      if ('$ne' in criterion) return record[field] !== criterion.$ne;
      throw new Error(`Unsupported fixture query for ${field}`);
    }
    return record[field] === criterion;
  });
}

function model(readRows) {
  const lean = (value) => ({ lean: async () => value });
  function create(fields) {
    const rows = readRows();
    const record = { _id: objectId(100 + rows.length), createdAt: new Date(), ...fields };
    rows.push(record);
    return record;
  }
  return {
    create: async (fields) => create(fields),
    find: (query) => ({ sort: () => lean(readRows().filter((item) => matches(item, query))) }),
    findOne: (query) => lean(readRows().find((item) => matches(item, query))),
    findOneAndUpdate: async (query, update, { upsert } = {}) => {
      const record = readRows().find((item) => matches(item, query));
      if (record) return Object.assign(record, update.$set);
      return upsert ? create({ ...query, ...update.$set }) : null;
    },
    findOneAndDelete: async (query) => {
      const rows = readRows();
      const index = rows.findIndex((item) => matches(item, query));
      return index === -1 ? null : rows.splice(index, 1)[0];
    },
    deleteMany: async (query) => {
      const rows = readRows();
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (matches(rows[index], query)) rows.splice(index, 1);
      }
    },
  };
}

test('Kanban API permission matrix', async (t) => {
  let state;
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const viewer = roles.find(({ key }) => req.get('Authorization') === `Bearer ${key}`);
    if (viewer) req.user = { _id: viewer.key, name: viewer.label, email: email(viewer.key) };
    next();
  });
  app.use(
    '/api/projects/:projectId',
    createKanbanRouter({
      Project: {
        ...model(() => state.projects),
        findById: async (id) => state.projects.find(({ _id }) => _id === id),
      },
      Task: { ...model(() => state.tasks), ensureTaskNumbers: async () => {} },
      TaskComment: model(() => state.comments),
      TaskPromptRecord: model(() => state.promptRecords),
      Milestone: model(() => state.milestones),
      Deliverable: model(() => state.deliverables),
      isReady: () => true,
    }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;

  for (const [action, method, route, body, statuses] of actions) {
    assert.equal(statuses.length, roles.length, `${action} must cover every role`);
    for (const [index, viewer] of roles.entries()) {
      const expected = statuses[index];
      const statusLabel = expected === DENIED_AS_NOT_FOUND ? '404 (denied as not found)' : expected;
      await t.test(`${viewer.label} · ${action} → ${statusLabel}`, async () => {
        state = fixtures(viewer);
        const isCalendar = route === '/assigned-tasks';
        const scope = isCalendar ? 'personal-calendar' : projectId;
        const response = await fetch(`${base}/${scope}${route}`, {
          method,
          headers: {
            Authorization: `Bearer ${viewer.key}`,
            ...(body && { 'Content-Type': 'application/json' }),
          },
          body: JSON.stringify(body),
        });
        const text = await response.text();
        assert.equal(response.status, expected, text);
        if (expected === DENIED_AS_NOT_FOUND) {
          assert.match(response.headers.get('Content-Type'), /application\/json/);
          assert.equal(typeof JSON.parse(text).error, 'string');
        }
        if (isCalendar) {
          const { tasks } = JSON.parse(text);
          const expectedTasks = viewer.role
            ? [ownTask, ownDoneTask, secondProjectTask, legacyOwnTask].sort()
            : [];
          assert.deepEqual(tasks.map(({ _id }) => _id).sort(), expectedTasks);
        }
      });
    }
  }
});
