// server/tests/taskArchive.test.js
// Tests for the Task Archive: the rule in taskArchive.js and the routes (with fake models, no database).
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { buildArchivedEntries } = require('../utils/taskArchive');
const createTaskArchiveRouter = require('../routes/taskArchiveRoutes');

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_PROJECT_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// Builds a small task like the ones the Kanban board saves.
const makeTask = (id, projectId, fields) => ({
  _id: id,
  projectId,
  title: `Task ${id}`,
  status: 'todo',
  type: 'feature',
  archived: false,
  ...fields,
});

test('buildArchivedEntries: only archived tasks, most recently archived first', () => {
  const tasks = [
    makeTask('1', PROJECT_ID, { archived: true, updatedAt: '2026-11-01T10:00:00Z' }),
    makeTask('2', PROJECT_ID, {}), // not archived
    makeTask('3', PROJECT_ID, { archived: true, updatedAt: '2026-11-05T10:00:00Z' }),
    makeTask('4', PROJECT_ID, { archived: true }), // no date at all: counts as oldest
  ];
  assert.deepEqual(buildArchivedEntries(tasks).map((entry) => entry.taskId), ['3', '1', '4']);
});

// ---- The routes, with fake models --------------------------------------------------------
// The fake Task model understands exact matches and { $ne: value }, which is all the routes use.
function matches(task, query) {
  return Object.entries(query).every(([key, value]) =>
    value !== null && typeof value === 'object' && '$ne' in value ? task[key] !== value.$ne : task[key] === value
  );
}

async function withServer(project, tasks, check) {
  const ProjectModel = { findById: () => ({ lean: async () => project }) };
  const TaskModel = {
    find: (query) => ({ lean: async () => tasks.filter((task) => matches(task, query)) }),
    countDocuments: async (query) => tasks.filter((task) => matches(task, query)).length,
    updateMany: async (query, update) => {
      const found = tasks.filter((task) => matches(task, query));
      found.forEach((task) => Object.assign(task, update.$set));
      return { modifiedCount: found.length };
    },
    findOneAndUpdate: (query, update) => ({
      lean: async () => {
        const task = tasks.find((item) => matches(item, query));
        if (task) Object.assign(task, update.$set);
        return task || null;
      },
    }),
  };
  const app = express();
  app.use('/api/projects/:projectId/archive', createTaskArchiveRouter({ ProjectModel, TaskModel }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/projects`;
  const call = async (path, method = 'GET') => {
    const response = await fetch(base + path, { method });
    return { status: response.status, body: await response.json() };
  };
  try {
    await check(call);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

const member = { _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'demo@example.com' }] };
const stranger = { _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'someone@else.com' }] };

test('GET: lists the archived tasks of this project and counts the Done tasks that could be archived', () => {
  const tasks = [
    makeTask('1', PROJECT_ID, { status: 'done', archived: true, updatedAt: '2026-11-05T10:00:00Z' }),
    makeTask('2', PROJECT_ID, { status: 'done' }),
    makeTask('3', PROJECT_ID, { status: 'todo' }),
    makeTask('4', OTHER_PROJECT_ID, { status: 'done', archived: true, updatedAt: '2026-11-05T10:00:00Z' }),
  ];
  return withServer(member, tasks, async (call) => {
    const { status, body } = await call(`/${PROJECT_ID}/archive`);
    assert.equal(status, 200);
    assert.deepEqual(body.data.tasks.map((task) => task.taskId), ['1']);
    assert.equal(body.data.eligibleToArchive, 1);
    assert.equal(body.data.projectName, 'Alpha');
  });
});

test('POST: archives only the Done tasks of this project', () => {
  const tasks = [
    makeTask('1', PROJECT_ID, { status: 'done' }),
    makeTask('2', PROJECT_ID, { status: 'done' }),
    makeTask('3', PROJECT_ID, { status: 'review' }),
    makeTask('4', OTHER_PROJECT_ID, { status: 'done' }),
  ];
  return withServer(member, tasks, async (call) => {
    const { status, body } = await call(`/${PROJECT_ID}/archive`, 'POST');
    assert.equal(status, 200);
    assert.equal(body.data.archivedCount, 2);
    assert.deepEqual(tasks.map((task) => task.archived), [true, true, false, false]);
    assert.ok(tasks[0].archivedAt instanceof Date);
    // Running it again has nothing left to archive.
    assert.equal((await call(`/${PROJECT_ID}/archive`, 'POST')).body.data.archivedCount, 0);
  });
});

test('PATCH restore: brings an archived task back and keeps its status', () => {
  const tasks = [makeTask('1', PROJECT_ID, { status: 'done', archived: true })];
  return withServer(member, tasks, async (call) => {
    const id = '000000000000000000000001';
    tasks[0]._id = id;
    const { status } = await call(`/${PROJECT_ID}/archive/${id}/restore`, 'PATCH');
    assert.equal(status, 200);
    assert.equal(tasks[0].archived, false);
    assert.equal(tasks[0].archivedAt, null);
    assert.equal(tasks[0].status, 'done');
  });
});

test('PATCH restore: a task that is not archived, or is in another project, gives 404', () => {
  const tasks = [
    makeTask('000000000000000000000001', PROJECT_ID, { status: 'done' }), // not archived
    makeTask('000000000000000000000002', OTHER_PROJECT_ID, { status: 'done', archived: true }),
  ];
  return withServer(member, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/000000000000000000000001/restore`, 'PATCH')).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive/000000000000000000000002/restore`, 'PATCH')).status, 404);
    assert.equal(tasks[1].archived, true); // the other project's task was not touched
  });
});

test('a bad task id gives 400', () =>
  withServer(member, [], async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/not-an-id/restore`, 'PATCH')).status, 400);
  }));

test('someone who is not a member gets 404 and nothing is archived', () => {
  const tasks = [makeTask('1', PROJECT_ID, { status: 'done' })];
  return withServer(stranger, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive`)).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive`, 'POST')).status, 404);
    assert.equal(tasks[0].archived, false);
  });
});

test('a bad project id gives 400', () =>
  withServer(null, [], async (call) => {
    assert.equal((await call('/not-an-id/archive')).status, 400);
  }));