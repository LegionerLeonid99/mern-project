/**
 * server/tests/dashboard.test.js
 * Purpose: HTTP contract test for the dashboard's "My tasks" aggregation endpoint.
 * Uses injected model doubles (same pattern as kanban/router.test.js) — no real
 * database is read or changed. Tests the createDashboardRouter factory with
 * mocked Task model and findMemberProjects function.
 *
 * Fits into: Run with `node --test tests/dashboard.test.js` from server/ directory.
 * Tests createDashboardRouter from routes/dashboardRoutes.js with various scenarios.
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-20 (origin branch UserDashboardSprint2-Laurat, commit "Link the My tasks card to real task counts via a new /api/dashboard/my-tasks endpoint, and fix projectRoutes never being mounted")
 * Contributors:
 *   - Laurat Koki (1 commit)
 * Commit history:
 *   2026-11-20 Laurat Koki: Link the My tasks card to real task counts via a new /api/dashboard/my-tasks endpoint, and fix projectRoutes never being mounted
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createDashboardRouter = require('../routes/dashboardRoutes');

/**
 * Generates an ISO date string (YYYY-MM-DD) offset from today at midnight.
 * @param {number} offsetDays - Days from today (negative = past, positive = future)
 * @returns {string} ISO date string
 */
function isoDate(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

/**
 * Creates a mock Task model with a find() chain that filters an in-memory task array.
 * @param {Object[]} tasks - Array of task objects with projectId, assigneeUserId, status, dueDate
 * @returns {Object} Mock model with find().select().lean() -> filtered tasks
 */
function makeTaskModel(tasks) {
  return {
    find: (query) => ({
      select: () => ({
        lean: async () =>
          tasks.filter(
            (task) =>
              query.projectId.$in.includes(task.projectId) &&
              task.assigneeUserId === query.assigneeUserId &&
              task.status !== query.status.$ne,
          ),
      }),
    }),
  };
}

/**
 * Starts an Express test server on a random port with the given router mounted at /api/dashboard.
 * @param {express.Router} router - Dashboard router to test
 * @returns {Promise<http.Server>} Listening server (call server.close() to stop)
 */
async function startServer(router) {
  const app = express();
  app.use('/api/dashboard', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return server;
}

test('my-tasks: counts open tasks assigned to the current user, split by due date', async (t) => {
  // Test intent: Verifies that GET /api/dashboard/my-tasks correctly aggregates
  // open tasks for the current user across their projects, splitting by due date:
  // - overdue: dueDate < today
  // - dueThisWeek: dueDate between today and today+7 days
  // - no due date: counted in total but not in splits
  // - done tasks: excluded entirely
  // - tasks in non-member projects: excluded
  // - tasks assigned to other users: excluded
  const tasks = [
    { projectId: 'p1', assigneeUserId: 'demo@example.com', status: 'todo', dueDate: isoDate(-2) }, // overdue
    { projectId: 'p1', assigneeUserId: 'demo@example.com', status: 'in-progress', dueDate: isoDate(3) }, // due this week
    { projectId: 'p2', assigneeUserId: 'demo@example.com', status: 'review', dueDate: null }, // no due date
    { projectId: 'p2', assigneeUserId: 'demo@example.com', status: 'done', dueDate: isoDate(1) }, // excluded: done
    { projectId: 'p1', assigneeUserId: 'someone-else@example.com', status: 'todo', dueDate: isoDate(1) }, // excluded: not mine
    { projectId: 'p3', assigneeUserId: 'demo@example.com', status: 'todo', dueDate: isoDate(1) }, // excluded: not my project
  ];
  const router = createDashboardRouter({
    getTaskModel: () => makeTaskModel(tasks),
    findMemberProjects: async () => [{ _id: 'p1' }, { _id: 'p2' }],
  });
  const server = await startServer(router);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/my-tasks`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(body.data, { total: 3, dueThisWeek: 1, overdue: 1, projectCount: 2 });
});

/**
 * Creates a mock TaskComment model with a find().sort().limit().lean() chain
 * that filters an in-memory comment array, mirroring the real schema's
 * `mentions: [{ memberId, name, start, end }]` shape.
 * @param {Object[]} comments
 * @returns {Object} Mock model
 */
function makeCommentModel(comments) {
  return {
    find: (query) => ({
      sort: () => ({
        limit: (n) => ({
          lean: async () =>
            comments
              .filter(
                (comment) =>
                  query.projectId.$in.includes(comment.projectId) &&
                  comment.mentions.some((m) => m.memberId === query.mentions.$elemMatch.memberId),
              )
              .slice(0, n),
        }),
      }),
    }),
  };
}

/**
 * Creates a mock Task model with a find().lean() chain (no .select(), unlike
 * makeTaskModel above) for the /mentions route's task-title lookup.
 * @param {Object[]} tasks - Array of { _id, title, projectId }
 * @returns {Object} Mock model
 */
function makeMentionTaskModel(tasks) {
  return {
    find: (query) => ({
      lean: async () => tasks.filter((task) => query._id.$in.includes(task._id)),
    }),
  };
}

test('mentions: returns comments mentioning the current user, with task title and project name attached', async (t) => {
  // Test intent: Verifies GET /api/dashboard/mentions finds comments across the
  // user's own projects whose `mentions` array names them, enriches each with
  // its task's title and its project's name (both needed since the comment
  // itself only stores ids), and excludes comments in projects the user isn't
  // a member of and comments that don't mention them at all.
  const comments = [
    {
      _id: 'c1',
      projectId: 'p1',
      taskId: 't1',
      authorName: 'Chidi',
      text: 'Hey @Demo can you check this?',
      mentions: [{ memberId: 'demo@example.com', name: 'Demo', start: 4, end: 9 }],
      createdAt: new Date().toISOString(),
    },
    {
      _id: 'c2',
      projectId: 'p1',
      taskId: 't1',
      authorName: 'Grace',
      text: 'Not mentioning anyone here.',
      mentions: [],
      createdAt: new Date().toISOString(),
    },
    {
      _id: 'c3',
      projectId: 'p3',
      taskId: 't3',
      authorName: 'Darwin',
      text: '@Demo this is in a project you are not in.',
      mentions: [{ memberId: 'demo@example.com', name: 'Demo', start: 0, end: 5 }],
      createdAt: new Date().toISOString(),
    },
  ];
  const tasks = [{ _id: 't1', title: 'Design dashboard wireframes', projectId: 'p1' }];
  const router = createDashboardRouter({
    getCommentModel: () => makeCommentModel(comments),
    getTaskModel: () => makeMentionTaskModel(tasks),
    findMemberProjects: async () => [{ _id: 'p1', name: 'CM6311 Group Project' }],
  });
  const server = await startServer(router);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/mentions`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].id, 'c1');
  assert.equal(body.data[0].taskTitle, 'Design dashboard wireframes');
  assert.equal(body.data[0].projectName, 'CM6311 Group Project');
  assert.equal(body.data[0].authorName, 'Chidi');
});

test('mentions: returns an empty list when the TaskComment model does not exist yet or the user has no projects', async (t) => {
  const router = createDashboardRouter({
    getCommentModel: () => null,
    findMemberProjects: async () => [],
  });
  const server = await startServer(router);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/mentions`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.data, []);
});

test('my-tasks: returns all zeros when the user has no projects or the Task model does not exist yet', async (t) => {
  // Test intent: Verifies edge cases return zeros instead of crashing:
  // - Task model not registered (getTaskModel returns null)
  // - User has no member projects (findMemberProjects returns empty array)
  // Both should return { total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 }
  const router = createDashboardRouter({
    getTaskModel: () => null,
    findMemberProjects: async () => [],
  });
  const server = await startServer(router);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/my-tasks`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.data, { total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 });
});
/**
 * Fake ActivityLog: filters an in-memory entries array by projectId.$in + verb.$in.
 */
function makeActivityModel(entries) {
  return {
    find: (query) => ({
      sort: () => ({
        limit: () => ({
          lean: async () =>
            entries.filter(
              (e) => query.projectId.$in.includes(e.projectId) && query.verb.$in.includes(e.verb),
            ),
        }),
      }),
    }),
  };
}

/**
 * Fake KanbanTask for the notifications feed: handles BOTH query shapes the
 * endpoint issues — the deadline query (assigneeUserId/status/archived) and
 * the mention back-join (by _id).
 */
function makeNotifTaskModel(tasks) {
  const filter = (query) => {
    if (query._id) return tasks.filter((t) => query._id.$in.some((id) => String(id) === t._id));
    return tasks.filter((t) => {
      const assigneeOk =
        typeof query.assigneeUserId === 'string'
          ? t.assigneeUserId === query.assigneeUserId
          : query.assigneeUserId.$in.includes(t.assigneeUserId);
      return (
        query.projectId.$in.includes(t.projectId) &&
        assigneeOk &&
        t.status !== query.status.$ne &&
        t.dueDate != null
      );
    });
  };
  return {
    // Supports both real-Mongoose chain shapes used by the endpoint:
    // find(query).select(fields).lean() and find(query, projection).lean().
    find: (query) => ({
      select: () => ({ lean: async () => filter(query) }),
      lean: async () => filter(query),
    }),
  };
}

/** Fake TaskComment matching the /mentions query shape (mentions.$elemMatch.memberId). */
function makeNotifCommentModel(comments) {
  return {
    find: (query) => ({
      sort: () => ({
        limit: () => ({
          lean: async () =>
            comments.filter(
              (c) =>
                query.projectId.$in.includes(c.projectId) &&
                c.mentions.some((m) => m.memberId === query.mentions.$elemMatch.memberId),
            ),
        }),
      }),
    }),
  };
}

async function startServerWithUser(router, user) {
  const app = express();
  app.use('/api/dashboard', (req, _res, next) => {
    req.user = user;
    next();
  });
  app.use('/api/dashboard', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return server;
}

test('notifications: merges mentions, invitations, deadlines, assignments and join-accepts, newest-first with unread flags', async (t) => {
  // Actor stub: demo@example.com last opened the bell 1 hour ago.
  const seenAt = new Date(Date.now() - 60 * 60 * 1000);
  const recent = new Date(Date.now() - 10 * 60 * 1000); // 10 min ago -> unread
  const recent2 = new Date(Date.now() - 20 * 60 * 1000); // 20 min ago -> unread
  const recent3 = new Date(Date.now() - 30 * 60 * 1000); // 30 min ago -> unread
  const old = new Date(Date.now() - 3 * 60 * 60 * 1000); // 3 h ago -> read

  const projects = [
    {
      _id: 'p1',
      name: 'Group 10',
      members: [{ email: 'demo@example.com', role: 'owner' }, { email: 'bob@example.com', role: 'member' }],
    },
  ];

  const comments = [
    { _id: 'c1', projectId: 'p1', taskId: 't1', authorName: 'Bob', text: 'ping @demo', mentions: [{ memberId: 'demo@example.com', name: 'Demo', start: 5, end: 10 }], createdAt: old },
    // mention on a deleted task -> dropped
    { _id: 'c2', projectId: 'p1', taskId: 'gone', authorName: 'Bob', text: 'x', mentions: [{ memberId: 'demo@example.com', name: 'Demo', start: 0, end: 5 }], createdAt: recent },
  ];
  const tasks = [
    { _id: 't1', projectId: 'p1', title: 'Write report', assigneeUserId: 'demo@example.com', status: 'todo', dueDate: isoDate(3), updatedAt: recent3 },
    { _id: 't2', projectId: 'p1', title: 'Done already', assigneeUserId: 'demo@example.com', status: 'done', dueDate: isoDate(1), updatedAt: recent }, // excluded: done
    { _id: 't3', projectId: 'p1', title: 'Not assigned to me', assigneeUserId: 'bob@example.com', status: 'todo', dueDate: isoDate(1), updatedAt: recent }, // excluded
    { _id: 't4', projectId: 'p1', title: 'Due next month', assigneeUserId: 'demo@example.com', status: 'todo', dueDate: isoDate(30), updatedAt: recent }, // excluded: > 7 days
    { _id: 't5', projectId: 'p1', title: 'Overdue task', assigneeUserId: 'demo@example.com', status: 'review', dueDate: isoDate(-2), updatedAt: old },
  ];
  const activities = [
    { _id: 'a1', projectId: 'p1', projectName: 'Group 10', verb: 'assigned', targetId: 't5', targetTitle: 'Overdue task', detail: 'demo@example.com', actorEmail: 'bob@example.com', actorName: 'Bob', createdAt: recent },
    { _id: 'a2', projectId: 'p1', projectName: 'Group 10', verb: 'assigned', targetId: 't1', targetTitle: 'Write report', detail: 'demo@example.com', actorEmail: 'demo@example.com', actorName: 'Demo', createdAt: recent }, // excluded: self-assignment
    { _id: 'a3', projectId: 'p1', projectName: 'Group 10', verb: 'joined_project', targetId: 'p1', targetTitle: 'Group 10', detail: 'member', actorEmail: 'bob@example.com', actorName: 'Bob', inviterEmail: 'demo@example.com', inviterName: 'Demo', createdAt: old },
    { _id: 'a4', projectId: 'p1', projectName: 'Group 10', verb: 'moved', targetId: 't1', targetTitle: 'Write report', detail: 'Review', actorEmail: 'bob@example.com', actorName: 'Bob', createdAt: recent }, // excluded: not a notification verb
  ];
  const invitedProjects = [
    { _id: 'p9', name: 'Other Board', createdAt: old, members: [{ email: 'alice@example.com', role: 'owner' }], invites: ['demo@example.com'], inviteDetails: [{ email: 'demo@example.com', role: 'member', invitedAt: recent2, expiresAt: null }] },
  ];

  const router = createDashboardRouter({
    getTaskModel: () => makeNotifTaskModel(tasks),
    getCommentModel: () => makeNotifCommentModel(comments),
    getActivityModel: () => makeActivityModel(activities),
    findMemberProjects: async () => projects,
    findInvitedProjects: async () => invitedProjects,
  });
  const server = await startServerWithUser(router, { _id: 'u1', email: 'demo@example.com', name: 'Demo User', notificationsSeenAt: seenAt });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/notifications`);
  const body = await response.json();
  assert.equal(response.status, 200);

  const rows = body.data.items.map((i) => ({ id: i.id, type: i.type, unread: i.unread }));
  // Newest-first expected: assigned a1, invite p9, deadline t1 (all recent), then
  // deadline t5 (old updatedAt), mention c1 (old), joined a3 (old).
  assert.deepEqual(rows, [
    { id: 'assigned:a1', type: 'assigned', unread: true },
    { id: 'invite:p9', type: 'invitation', unread: true },
    { id: 'deadline:t1', type: 'deadline', unread: true },
    { id: 'deadline:t5', type: 'deadline', unread: false },
    { id: 'mention:c1', type: 'mention', unread: false },
    { id: 'joined:a3', type: 'joined_project', unread: false },
  ]);
  assert.equal(body.data.unseenCount, 3);
  const deadlineT5 = body.data.items.find((i) => i.id === 'deadline:t5');
  assert.equal(deadlineT5.detail, 'overdue');
});

test('notifications: POST /seen stamps notificationsSeenAt on the acting user', async (t) => {
  const updates = [];
  const router = createDashboardRouter({
    getTaskModel: () => makeNotifTaskModel([]),
    getCommentModel: () => makeNotifCommentModel([]),
    getActivityModel: () => makeActivityModel([]),
    findMemberProjects: async () => [],
    findInvitedProjects: async () => [],
    getUserModel: () => ({ updateOne: async (filter, update) => { updates.push({ filter, update }); } }),
  });
  const server = await startServerWithUser(router, { _id: 'u1', email: 'demo@example.com', name: 'Demo User', notificationsSeenAt: null });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard/notifications/seen`, { method: 'POST' });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(updates.length, 1);
  assert.equal(String(updates[0].filter._id), 'u1');
  assert.ok(updates[0].update.$set.notificationsSeenAt instanceof Date);
});
