// server/routes/dashboardRoutes.js
// Aggregated numbers for the user dashboard's stat cards. Reads the
// Project model (Gustas) and the Kanban Task model (Fontaine) that
// already exist — no new schemas, so there's one source of truth for
// task/project data instead of a duplicate.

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