// server/routes/dashboardRoutes.js
// Aggregated numbers for the user dashboard's stat cards. Reads the
// Project model (Gustas) and the Kanban Task model (Fontaine) that
// already exist — no new schemas, so there's one source of truth for
// task/project data instead of a duplicate.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { logActivity } = require('../utils/activityLog');

// TEMPORARY: same demo-user stand-in as projectRoutes.js, until real
// login exists. assigneeUserId on a Kanban task is a free-text string
// with no User model behind it yet, so this email is also the
// placeholder "assignee id" value used to mean "assigned to me".
const CURRENT_USER = { name: 'Demo User', email: 'demo@example.com' };

// Dependency injection (same pattern as kanban/router.js) lets this be
// unit tested without a real database or the Kanban teammate's model
// having to exist yet.
function createDashboardRouter({ getTaskModel, findMemberProjects, getActivityModel } = {}) {
  const router = express.Router();

  const resolveTaskModel = getTaskModel || (() => require('mongoose').models.KanbanTask);
  const resolveProjects =
    findMemberProjects ||
    ((actorEmail) =>
      Project.find({ 'members.email': actorEmail, archived: { $ne: true } }, '_id').lean());
  const resolveActivityModel = getActivityModel || (() => require('../models/ActivityLog'));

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

  // GET /api/dashboard/my-invitations
  // Projects where the current user's email is in project.invites but they
  // aren't a member yet — the "Received" list on the Invitations page.
  // Project.invites only has emails, so inviteDetails (same array index by
  // email) supplies the offered role, and the member with role "owner" is
  // who invited them (only owners can invite — see memberRoutes.js).
  router.get('/my-invitations', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const projects = await Project.find(
      { invites: actorEmail, archived: { $ne: true } },
      'name description createdAt members invites inviteDetails'
    ).lean();

    const data = projects.map((project) => {
      const detail = (project.inviteDetails || []).find((item) => item.email === actorEmail);
      const owner = (project.members || []).find((member) => member.role === 'owner');
      return {
        id: String(project._id),
        projectName: project.name,
        description: project.description || '',
        role: detail?.role || 'member',
        invitedAt: detail?.invitedAt || project.createdAt,
        invitedByName: owner?.name || null,
        memberCount: (project.members || []).length,
        memberNames: (project.members || []).slice(0, 4).map((member) => member.name),
      };
    });

    res.json({ ok: true, data });
  });

  // GET /api/dashboard/my-sent-invitations
  // Every pending invite across every project the current user owns — the
  // "Sent" tab on the Invitations page. (Only owners can send invites —
  // see memberRoutes.js's requireOwner — so "projects I own" is exactly
  // "projects whose invites I sent".) Flattens project.inviteDetails
  // across projects into one list, newest first.
  router.get('/my-sent-invitations', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const projects = await Project.find(
      { 'members.email': actorEmail, 'members.role': 'owner', archived: { $ne: true } },
      'name inviteDetails'
    ).lean();

    const data = projects
      .flatMap((project) =>
        (project.inviteDetails || []).map((detail) => ({
          projectId: String(project._id),
          projectName: project.name,
          email: detail.email,
          role: detail.role,
          invitedAt: detail.invitedAt,
        }))
      )
      .sort((a, b) => new Date(b.invitedAt) - new Date(a.invitedAt));

    res.json({ ok: true, data });
  });

  // GET /api/dashboard/activity
  // Backs the dashboard's "Recent activity" card and the #activity page
  // (both were hardcoded demo data before — see RecentActivity.jsx and
  // Activity.jsx's own comments). Newest first, across every project the
  // acting user is a member of; `mine` lets the client do the "Everyone" /
  // "Just me" split without a second request. `kind` is derived here
  // rather than stored, since it's just a grouping of `verb` for the
  // #activity page's type tabs.
  router.get('/activity', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const projects = await resolveProjects(actorEmail);
    const projectIds = projects.map((project) => String(project._id));

    const ActivityLog = resolveActivityModel();
    if (!ActivityLog || !projectIds.length) return res.json({ ok: true, data: [] });

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
    const entries = await ActivityLog.find({ projectId: { $in: projectIds } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const data = entries.map((entry) => ({
      id: String(entry._id),
      verb: entry.verb,
      kind: entry.verb === 'joined_project' ? 'membership' : 'task',
      targetType: entry.targetType,
      targetTitle: entry.targetTitle,
      projectName: entry.projectName,
      detail: entry.detail || '',
      actorEmail: entry.actorEmail,
      actorName: entry.actorName,
      inviterEmail: entry.inviterEmail || null,
      inviterName: entry.inviterName || null,
      createdAt: entry.createdAt,
      mine: entry.actorEmail === actorEmail,
    }));

    res.json({ ok: true, data });
  });

  function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
  }

  async function findInvitedProject(projectId, actorEmail) {
    if (!mongoose.isValidObjectId(projectId)) throw httpError(400, 'That project id is not valid.');
    const project = await Project.findById(projectId);
    if (!project) throw httpError(404, 'Project not found.');
    if (!project.invites.includes(actorEmail)) {
      throw httpError(409, "You don't have a pending invitation to this project.");
    }
    return project;
  }

  // POST /api/dashboard/my-invitations/:projectId/accept
  // Moves the current user from invites/inviteDetails into members, using
  // the role they were offered (defaults to "member" if somehow missing).
  router.post('/my-invitations/:projectId/accept', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const actorName = req.user ? req.user.name : CURRENT_USER.name;
    const project = await findInvitedProject(req.params.projectId, actorEmail);

    const detail = project.inviteDetails.find((item) => item.email === actorEmail);
    const role = detail?.role || 'member';

    project.members.push({ name: actorName, email: actorEmail, role, joinedAt: new Date() });
    project.invites = project.invites.filter((email) => email !== actorEmail);
    project.inviteDetails = project.inviteDetails.filter((item) => item.email !== actorEmail);
    await project.save();

    res.json({ ok: true, data: { id: String(project._id), projectName: project.name, role } });

    // The inviter (project owner) is stored alongside the accepter so the
    // feed can read "<owner> added <accepter> to <project>" to everyone
    // else, while the accepter's own ("Just me") feed reads "accepted the
    // invitation to <project>" instead — see RecentActivity.jsx/
    // Activity.jsx's activityFeed.js phrasing helper.
    const owner = project.members.find((member) => member.role === 'owner' && member.email !== actorEmail);
    logActivity({
      projectId: String(project._id),
      projectName: project.name,
      verb: 'joined_project',
      targetType: 'project',
      targetId: String(project._id),
      targetTitle: project.name,
      detail: role,
      actorEmail,
      actorName,
      inviterEmail: owner?.email || null,
      inviterName: owner?.name || null,
    });
  });

  // POST /api/dashboard/my-invitations/:projectId/decline
  // Just removes the pending invite — never touches members.
  router.post('/my-invitations/:projectId/decline', async (req, res) => {
    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const project = await findInvitedProject(req.params.projectId, actorEmail);

    project.invites = project.invites.filter((email) => email !== actorEmail);
    project.inviteDetails = project.inviteDetails.filter((item) => item.email !== actorEmail);
    await project.save();

    res.json({ ok: true, data: { id: String(project._id), declined: true } });
  });

  // Error handler for the two routes above (findInvitedProject throws
  // status-carrying errors). Express 5 forwards async rejections here.
  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({
      ok: false,
      error: err.status ? err.message : 'Something went wrong on the server.',
    });
  });

  return router;
}

module.exports = createDashboardRouter;