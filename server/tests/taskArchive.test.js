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
const ID1 = '000000000000000000000001';
const ID2 = '000000000000000000000002';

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

test('buildArchivedEntries: keeps the priority and the assignee for the page and the permission check', () => {
  const [entry] = buildArchivedEntries([makeTask('1', PROJECT_ID, { archived: true, priority: 'high', assigneeUserId: 'a@b.com' })]);
  assert.equal(entry.priority, 'high');
  assert.equal(entry.assigneeUserId, 'a@b.com');
});

// ---- The routes, with fake models --------------------------------------------------------
// The fake models understand exact matches, { $ne: value } and { $in: [...] }, which is all the routes use.
function matches(item, query) {
  return Object.entries(query).every(([key, value]) => {
    if (value !== null && typeof value === 'object' && '$ne' in value) return item[key] !== value.$ne;
    if (value !== null && typeof value === 'object' && '$in' in value) return value.$in.includes(item[key]);
    return item[key] === value;
  });
}

// Takes the matching items out of a list (what deleteOne / deleteMany do).
function removeFrom(list, query) {
  const kept = list.filter((item) => !matches(item, query));
  const removed = list.length - kept.length;
  list.splice(0, list.length, ...kept);
  return removed;
}

async function withServer(project, tasks, check, { records = [], comments = [] } = {}) {
  const ProjectModel = { findById: () => ({ lean: async () => project }) };
  const TaskModel = {
    find: (query) => ({ lean: async () => tasks.filter((task) => matches(task, query)) }),
    findOne: (query) => ({ lean: async () => tasks.find((task) => matches(task, query)) || null }),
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
    deleteOne: async (query) => ({ deletedCount: removeFrom(tasks, query) }),
  };
  const PromptRecordModel = { deleteMany: async (query) => ({ deletedCount: removeFrom(records, query) }) };
  const CommentModel = { deleteMany: async (query) => ({ deletedCount: removeFrom(comments, query) }) };

  const app = express();
  app.use('/api/projects/:projectId/archive', createTaskArchiveRouter({ ProjectModel, TaskModel, PromptRecordModel, CommentModel }));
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

// The person asking is the demo user (nobody is signed in in these tests), with the role we choose.
const projectWithRole = (role) => ({ _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'demo@example.com', role }] });
const owner = projectWithRole('owner');
const observer = projectWithRole('observer');
const stranger = { _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'someone@else.com', role: 'owner' }] };

test('GET: lists the archived tasks of this project and counts the Done tasks that could be archived', () => {
  const tasks = [
    makeTask('1', PROJECT_ID, { status: 'done', archived: true, updatedAt: '2026-11-05T10:00:00Z' }),
    makeTask('2', PROJECT_ID, { status: 'done' }),
    makeTask('3', PROJECT_ID, { status: 'todo' }),
    makeTask('4', OTHER_PROJECT_ID, { status: 'done', archived: true, updatedAt: '2026-11-05T10:00:00Z' }),
  ];
  return withServer(owner, tasks, async (call) => {
    const { status, body } = await call(`/${PROJECT_ID}/archive`);
    assert.equal(status, 200);
    assert.deepEqual(body.data.tasks.map((task) => task.taskId), ['1']);
    assert.equal(body.data.eligibleToArchive, 1);
    assert.equal(body.data.projectName, 'Alpha');
    assert.equal(body.data.canArchive, true);
  });
});

test('GET: each task says if this person may restore or delete it', async () => {
  const archived = (assignee) => makeTask(ID1, PROJECT_ID, { archived: true, assigneeUserId: assignee });
  // An owner may do everything.
  await withServer(owner, [archived(null)], async (call) => {
    const [task] = (await call(`/${PROJECT_ID}/archive`)).body.data.tasks;
    assert.equal(task.canRestore, true);
    assert.equal(task.canDelete, true);
  });
  // An observer can only look.
  await withServer(observer, [archived('demo@example.com')], async (call) => {
    const { data } = (await call(`/${PROJECT_ID}/archive`)).body;
    assert.equal(data.tasks[0].canRestore, false);
    assert.equal(data.tasks[0].canDelete, false);
    assert.equal(data.canArchive, false);
  });
  // A member may only restore and delete the tasks assigned to them.
  const memberProject = projectWithRole('member');
  await withServer(memberProject, [archived('demo@example.com'), makeTask(ID2, PROJECT_ID, { archived: true })], async (call) => {
    const flags = (await call(`/${PROJECT_ID}/archive`)).body.data.tasks.map((task) => [task.taskId, task.canRestore, task.canDelete]);
    assert.deepEqual(flags.sort(), [[ID1, true, true], [ID2, false, false]]);
  });
});

test('POST: archives only the Done tasks of this project', () => {
  const tasks = [
    makeTask('1', PROJECT_ID, { status: 'done' }),
    makeTask('2', PROJECT_ID, { status: 'done' }),
    makeTask('3', PROJECT_ID, { status: 'review' }),
    makeTask('4', OTHER_PROJECT_ID, { status: 'done' }),
  ];
  return withServer(owner, tasks, async (call) => {
    const { status, body } = await call(`/${PROJECT_ID}/archive`, 'POST');
    assert.equal(status, 200);
    assert.equal(body.data.archivedCount, 2);
    assert.deepEqual(tasks.map((task) => task.archived), [true, true, false, false]);
    assert.ok(tasks[0].archivedAt instanceof Date);
    // Running it again has nothing left to archive.
    assert.equal((await call(`/${PROJECT_ID}/archive`, 'POST')).body.data.archivedCount, 0);
  });
});

test('POST: an observer cannot archive (403) and nothing changes', () => {
  const tasks = [makeTask('1', PROJECT_ID, { status: 'done' })];
  return withServer(observer, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive`, 'POST')).status, 403);
    assert.equal(tasks[0].archived, false);
  });
});

test('PATCH restore: brings an archived task back and keeps its status', () => {
  const tasks = [makeTask(ID1, PROJECT_ID, { status: 'done', archived: true })];
  return withServer(owner, tasks, async (call) => {
    const { status } = await call(`/${PROJECT_ID}/archive/${ID1}/restore`, 'PATCH');
    assert.equal(status, 200);
    assert.equal(tasks[0].archived, false);
    assert.equal(tasks[0].archivedAt, null);
    assert.equal(tasks[0].status, 'done');
  });
});

test('PATCH restore: an observer gets 403, and a member can only restore their own task', async () => {
  const tasks = [makeTask(ID1, PROJECT_ID, { archived: true, assigneeUserId: 'demo@example.com' }), makeTask(ID2, PROJECT_ID, { archived: true })];
  await withServer(observer, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}/restore`, 'PATCH')).status, 403);
  });
  await withServer(projectWithRole('member'), tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID2}/restore`, 'PATCH')).status, 403);
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}/restore`, 'PATCH')).status, 200);
  });
  assert.deepEqual(tasks.map((task) => task.archived), [false, true]);
});

test('PATCH restore: a task that is not archived, or is in another project, gives 404', () => {
  const tasks = [
    makeTask(ID1, PROJECT_ID, { status: 'done' }), // not archived
    makeTask(ID2, OTHER_PROJECT_ID, { status: 'done', archived: true }),
  ];
  return withServer(owner, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}/restore`, 'PATCH')).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID2}/restore`, 'PATCH')).status, 404);
    assert.equal(tasks[1].archived, true); // the other project's task was not touched
  });
});

test('DELETE: removes an archived task with its prompt records and comments, and nothing else', async () => {
  const tasks = [
    makeTask(ID1, PROJECT_ID, { archived: true }),
    makeTask(ID2, PROJECT_ID, { archived: true }),
  ];
  const records = [{ _id: 'r1', projectId: PROJECT_ID, taskId: ID1 }, { _id: 'r2', projectId: PROJECT_ID, taskId: ID2 }];
  const comments = [{ _id: 'c1', projectId: PROJECT_ID, taskId: ID1 }, { _id: 'c2', projectId: PROJECT_ID, taskId: ID2 }];
  await withServer(owner, tasks, async (call) => {
    const { status, body } = await call(`/${PROJECT_ID}/archive/${ID1}`, 'DELETE');
    assert.equal(status, 200);
    assert.equal(body.data.taskId, ID1);
  }, { records, comments });
  assert.deepEqual(tasks.map((task) => task._id), [ID2]);
  assert.deepEqual(records.map((record) => record._id), ['r2']);
  assert.deepEqual(comments.map((comment) => comment._id), ['c2']);
});

test('DELETE: a task on the board (not archived) cannot be deleted here', () => {
  const tasks = [makeTask(ID1, PROJECT_ID, { status: 'done' })];
  return withServer(owner, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}`, 'DELETE')).status, 404);
    assert.equal(tasks.length, 1);
  });
});

test('DELETE: an observer gets 403 and the task stays', () => {
  const tasks = [makeTask(ID1, PROJECT_ID, { archived: true })];
  return withServer(observer, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}`, 'DELETE')).status, 403);
    assert.equal(tasks.length, 1);
  });
});

test('a bad task id gives 400', () =>
  withServer(owner, [], async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive/not-an-id/restore`, 'PATCH')).status, 400);
    assert.equal((await call(`/${PROJECT_ID}/archive/not-an-id`, 'DELETE')).status, 400);
  }));

test('someone who is not a member gets 404 and nothing changes', () => {
  const tasks = [makeTask(ID1, PROJECT_ID, { status: 'done', archived: true })];
  return withServer(stranger, tasks, async (call) => {
    assert.equal((await call(`/${PROJECT_ID}/archive`)).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive`, 'POST')).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}/restore`, 'PATCH')).status, 404);
    assert.equal((await call(`/${PROJECT_ID}/archive/${ID1}`, 'DELETE')).status, 404);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].archived, true);
  });
});

test('a bad project id gives 400', () =>
  withServer(null, [], async (call) => {
    assert.equal((await call('/not-an-id/archive')).status, 400);
  }));