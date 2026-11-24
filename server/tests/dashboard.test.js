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