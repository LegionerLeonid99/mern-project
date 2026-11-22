/**
 * server/routes/dashboardRoutes.js
 * Purpose: Exports createDashboardRouter() factory for /api/dashboard — provides
 * the GET /my-tasks endpoint that aggregates open KanbanTask counts for the
 * current user across all their projects (open, due this week, overdue).
 *
 * Fits into: Mounted at /api/dashboard in server/index.js. Uses Project model (models/Project.js)
 * and KanbanTask model (kanban/models.js) via dependency injection for testability.
 * The router reads req.user (from attachUser middleware) or falls back to CURRENT_USER demo.
 * Returns { total, dueThisWeek, overdue, projectCount } for the "My tasks" dashboard card.
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-20 (origin branch UserDashboardSprint2-Laurat, commit "Link the My tasks card to real task counts via a new /api/dashboard/my-tasks endpoint, and fix projectRoutes never being mounted")
 * Contributors:
 *   - Laurat Koki (1 commit)
 *   - c24059454 (1 commit)
 * Commit history:
 *   2026-11-20 c24059454: Merge origin/UserDashboardSprint2-Laurat into Daniil-Sprint2
 *   2026-11-20 Laurat Koki: Link the My tasks card to real task counts via a new /api/dashboard/my-tasks endpoint, and fix projectRoutes never being mounted
 */

const express = require('express');
const Project = require('../models/Project');

// TEMPORARY: same demo-user stand-in as projectRoutes.js, until real
// login exists. assigneeUserId on a Kanban task is a free-text string
// with no User model behind it yet, so this email is also the
// placeholder "assignee id" value used to mean "assigned to me".
const CURRENT_USER = { name: 'Demo User', email: 'demo@example.com' };

// Dependency injection (same pattern as kanban/router.js) lets this be
// unit tested without a real database or the Kanban teammate's model
// having to exist yet.
// Added by Laurat Koki on 2026-11-20 (Link the My tasks card to real task counts...)
/**
 * Creates the dashboard router with injectable dependencies for testing.
 * @param {Object} options - Dependency injection options
 * @param {Function} [options.getTaskModel] - Sync function returning KanbanTask model (default: mongoose.models.KanbanTask)
 * @param {Function} [options.findMemberProjects] - Async function(actorEmail) returning projects where user is member (default: Project.find with members.email match)
 * @returns {express.Router} Router with GET /my-tasks endpoint
 */
function createDashboardRouter({ getTaskModel, findMemberProjects } = {}) {
  const router = express.Router();

  const resolveTaskModel = getTaskModel || (() => require('mongoose').models.KanbanTask);
  const resolveProjects =
    findMemberProjects ||
    ((actorEmail) =>
      Project.find({ 'members.email': actorEmail, archived: { $ne: true } }, '_id').lean());

  // GET /api/dashboard/my-tasks
  // Tasks assigned to the current user, across every project they're a
  // member of, that aren't done yet — the count behind the "My tasks"
  // stat card. Also returns due-this-week/overdue splits so those stat
  // cards can be wired up the same way later.
  // Added by Laurat Koki on 2026-11-20 (Link the My tasks card to real task counts...)
  /**
   * @route GET /api/dashboard/my-tasks
   * @param {Object} req - Express request object (req.user from attachUser middleware)
   * @param {Object} res - Express response object
   * @returns {Object} 200 { ok: true, data: { total, dueThisWeek, overdue, projectCount } }
   * @description Determines actor email from req.user or CURRENT_USER fallback.
   *   Resolves member projects via findMemberProjects (default: Project.find by members.email).
   *   Resolves Task model via getTaskModel (default: mongoose.models.KanbanTask).
   *   If no Task model or no projects, returns zeros.
   *   Queries tasks where projectId in user's projects, assigneeUserId === actorEmail, status !== 'done'.
   *   Selects only projectId and dueDate. Computes:
   *     - total: all matching tasks
   *     - overdue: dueDate < start of today
   *     - dueThisWeek: dueDate between today and today+7 days
   *     - projectCount: unique projects with at least one matching task
   * @throws {500} Unexpected server error
   */
  router.get('/my-tasks', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const projects = await resolveProjects(actorEmail);
    const projectIds = projects.map((project) => String(project._id));

    const Task = resolveTaskModel();
    if (!Task || !projectIds.length) {
      return res.json({ ok: true, data: { total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 } });
    }

    const tasks = await Task.find({
      projectId: { $in: projectIds },
      assigneeUserId: actorEmail,
      status: { $ne: 'done' },
    })
      .select('projectId dueDate')
      .lean();

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const weekFromNow = new Date(startOfToday);
    weekFromNow.setDate(weekFromNow.getDate() + 7);

    let dueThisWeek = 0;
    let overdue = 0;
    const projectsWithTasks = new Set();

    tasks.forEach((task) => {
      projectsWithTasks.add(task.projectId);
      if (!task.dueDate) return;
      const due = new Date(task.dueDate);
      if (due < startOfToday) overdue += 1;
      else if (due <= weekFromNow) dueThisWeek += 1;
    });

    res.json({
      ok: true,
      data: { total: tasks.length, dueThisWeek, overdue, projectCount: projectsWithTasks.size },
    });
  });

  return router;
}

module.exports = createDashboardRouter;