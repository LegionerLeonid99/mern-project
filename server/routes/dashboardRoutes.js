// server/routes/dashboardRoutes.js
// Aggregated numbers for the user dashboard's stat cards. Reads the
// Project model (Gustas) and the Kanban Task model (Fontaine) that
// already exist — no new schemas, so there's one source of truth for
// task/project data instead of a duplicate.

const express = require('express');
const Project = require('../models/Project');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { requireAuth } = require('../middleware/auth');
const {
  hasPermission,
} = require('../middleware/projectPermissions');

// SPRINT 3 - Removed the temporary demo user.
// Dashboard statistics now use the authenticated user's ID.

// Dependency injection (same pattern as kanban/router.js) lets this be
// unit tested without a real database or the Kanban teammate's model
// having to exist yet.
function createDashboardRouter({
  getTaskModel,
  findMemberProjects,
} = {}) {
  const router = express.Router();

  // SPRINT 3 - All dashboard endpoints require authentication.
  router.use(requireAuth);

  const resolveTaskModel =
    getTaskModel ||
    (() => require('mongoose').models.KanbanTask);

  // SPRINT 3 - Find projects using authenticated user IDs
  // instead of email addresses.
  const resolveProjects =
    findMemberProjects ||
    ((actorId) =>
      Project.find(
        {
          'members.userId': actorId,
          archived: { $ne: true },
        },
        '_id members'
      ).lean());

  // GET /api/dashboard/my-tasks
  // Tasks assigned to the current user, across every project they're a
  // member of, that aren't done yet — the count behind the "My tasks"
  // stat card. Also returns due-this-week/overdue splits so those stat
  // cards can be wired up the same way later.
  router.get('/my-tasks', async (req, res) => {
    // SPRINT 3 - Use the authenticated user's identity.
    const actorId = String(req.user._id);

    const projects = await resolveProjects(actorId);

    // SPRINT 3 - Verify membership and task viewing permissions.
    const authorisedProjects = projects.filter((project) => {
      const currentMember = project.members?.find(
        (member) =>
          member.userId &&
          String(member.userId) === actorId
      );

      return (
        currentMember &&
        hasPermission(currentMember.role, 'view_tasks')
      );
    });

    const projectIds = authorisedProjects.map(
      (project) => String(project._id)
    );

    const Task = resolveTaskModel();

    if (!Task || !projectIds.length) {
      return res.json({
        ok: true,
        data: {
          total: 0,
          dueThisWeek: 0,
          overdue: 0,
          projectCount: 0,
        },
      });
    }

    // SPRINT 3 - Only retrieve tasks assigned to the authenticated
    // user within projects they are permitted to access.
    const tasks = await Task.find({
      projectId: { $in: projectIds },
      assigneeUserId: actorId,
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

      if (due < startOfToday) {
        overdue += 1;
      } else if (due <= weekFromNow) {
        dueThisWeek += 1;
      }
    });

    res.json({
      ok: true,
      data: {
        total: tasks.length,
        dueThisWeek,
        overdue,
        projectCount: projectsWithTasks.size,
      },
    });
  });

  // SPRINT 3 - Handle dashboard errors consistently.
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    console.error('Dashboard route error:', error);

    res.status(500).json({
      ok: false,
      error: 'Could not load dashboard statistics.',
    });
  });

  return router;
}

module.exports = createDashboardRouter;