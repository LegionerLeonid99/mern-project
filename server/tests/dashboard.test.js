// server/tests/dashboard.test.js
// HTTP contract test for the dashboard's "My tasks" aggregation, using
// injected model doubles (same pattern as kanban/router.test.js): no
// real database is read or changed.
// Run with: npm test (inside the server folder)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createDashboardRouter = require('../routes/dashboardRoutes');

function isoDate(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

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

async function startServer(router) {
  const app = express();
  app.use('/api/dashboard', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return server;
}

test('my-tasks: counts open tasks assigned to the current user, split by due date', async (t) => {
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

test('my-tasks: returns all zeros when the user has no projects or the Task model does not exist yet', async (t) => {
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