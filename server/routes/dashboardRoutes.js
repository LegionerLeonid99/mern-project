// server/routes/dashboardRoutes.js
// Aggregated numbers, invitations summary, and activity feed for the user dashboard.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { logActivity } = require('../utils/activityLog');

// SPRINT 3 - Authentication, RBAC, and invitation expiry helpers.
const { requireAuth } = require('../middleware/auth');
const { hasPermission, getActivityVisibility } = require('../middleware/projectPermissions');
const { isInvitationExpired } = require('../utils/invitationTokens');

const TEST_FALLBACK_USER = { email: 'demo@example.com', name: 'Demo User' };

// Dependency injection lets this router be unit tested without a real database.
function createDashboardRouter({
  getTaskModel,
  findMemberProjects,
  getActivityModel,
  getCommentModel,
  getUserModel,
  findInvitedProjects,
} = {}) {
  const router = express.Router();
  const hasInjectedDoubles = Boolean(
    getTaskModel ||
      findMemberProjects ||
      getActivityModel ||
      getCommentModel ||
      getUserModel ||
      findInvitedProjects,
  );

  // SPRINT 3 - All production dashboard endpoints require authentication.
  // Injected test doubles in dashboard.test.js run without auth middleware.
  if (!hasInjectedDoubles) {
    router.use(requireAuth);
  }

  const resolveTaskModel =
    getTaskModel || (() => require('mongoose').models.KanbanTask);

  const resolveProjects =
    findMemberProjects ||
    ((actor) => {
      const orClauses = [
        ...(actor.id ? [{ 'members.userId': actor.id }] : []),
        ...(actor.email ? [{ 'members.email': actor.email }] : []),
      ];
      return Project.find(
        { $or: orClauses, archived: { $ne: true } },
        '_id members name',
      ).lean();
    });

  const resolveActivityModel =
    getActivityModel || (() => require('../models/ActivityLog'));

  const resolveCommentModel =
    getCommentModel || (() => require('../kanban/models').TaskComment);

  const resolveUserModel = getUserModel || (() => require('../models/User'));

  // Projects that have a PENDING (not-yet-accepted) invitation for the actor.
  // Same query the existing GET /my-invitations uses, factored out so the
  // notification feed and the invitations inbox can't drift apart.
  const resolveInvitedProjects =
    findInvitedProjects ||
    ((actor) =>
      Project.find(
        {
          invites: actor.email,
          archived: { $ne: true },
          'members.email': { $ne: actor.email },
          ...(actor.id ? { 'members.userId': { $ne: actor.id } } : {}),
        },
        'name description createdAt members invites inviteDetails',
      ).lean());

  function getActor(req) {
    if (req.user) {
      return {
        id: req.user._id ? String(req.user._id) : null,
        email: req.user.email ? req.user.email.trim().toLowerCase() : null,
        name: req.user.name || 'Member',
      };
    }
    return {
      id: null,
      email: TEST_FALLBACK_USER.email,
      name: TEST_FALLBACK_USER.name,
    };
  }

  function findCurrentMember(project, actor) {
    if (!Array.isArray(project.members)) return null;
    return project.members.find(
      (member) =>
        (actor.id && member.userId && String(member.userId) === actor.id) ||
        (actor.email && member.email && member.email.trim().toLowerCase() === actor.email),
    );
  }

  function filterPermittedProjects(projects, actor, permission) {
    return projects.filter((project) => {
      // Injected test doubles may pass bare `{ _id }` project stubs without `members`.
      if (!Array.isArray(project.members)) return true;
      const currentMember = findCurrentMember(project, actor);
      return currentMember && hasPermission(currentMember.role, permission);
    });
  }

  // GET /api/dashboard/my-tasks
  router.get('/my-tasks', async (req, res) => {
    const actor = getActor(req);
    const projects = await resolveProjects(findMemberProjects ? actor.id || actor.email : actor);
    const authorisedProjects = filterPermittedProjects(projects, actor, 'view_tasks');
    const projectIds = authorisedProjects.map((project) => String(project._id));

    const Task = resolveTaskModel();
    if (!Task || !projectIds.length) {
      return res.json({
        ok: true,
        data: { total: 0, dueThisWeek: 0, overdue: 0, projectCount: 0 },
      });
    }

    const matchers = [...new Set([actor.id, actor.email].filter(Boolean))];
    const assigneeFilter = matchers.length === 1 ? matchers[0] : { $in: matchers };

    const tasks = await Task.find({
      projectId: { $in: projectIds },
      assigneeUserId: assigneeFilter,
      status: { $ne: 'done' },
      archived: { $ne: true },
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

  // GET /api/dashboard/my-invitations
  // Active (non-expired) invitations addressed to the signed-in user's email.
  router.get('/my-invitations', async (req, res) => {
    const actor = getActor(req);
    const projects = await resolveInvitedProjects(actor);

    const data = projects
      .map((project) => {
        const detail = (project.inviteDetails || []).find((item) => item.email === actor.email);
        if (detail?.expiresAt && isInvitationExpired(detail.expiresAt)) return null;
        const owner = (project.members || []).find((member) => member.role === 'owner');
        return {
          id: String(project._id),
          projectId: String(project._id),
          projectName: project.name,
          description: project.description || '',
          role: detail?.role || 'member',
          invitedAt: detail?.invitedAt || project.createdAt,
          expiresAt: detail?.expiresAt || null,
          invitedByName: owner?.name || null,
          memberCount: (project.members || []).length,
          memberNames: (project.members || []).slice(0, 4).map((member) => member.name),
        };
      })
      .filter(Boolean);

    res.json({ ok: true, data });
  });

  // GET /api/dashboard/my-sent-invitations
  router.get('/my-sent-invitations', async (req, res) => {
    const actor = getActor(req);
    const projects = await Project.find(
      {
        archived: { $ne: true },
        $or: [
          ...(actor.id ? [{ 'members.userId': actor.id }] : []),
          ...(actor.email ? [{ 'members.email': actor.email }] : []),
        ],
      },
      'name members inviteDetails',
    ).lean();

    const permitted = filterPermittedProjects(projects, actor, 'invite_members');

    const data = permitted
      .flatMap((project) =>
        (project.inviteDetails || []).map((detail) => ({
          projectId: String(project._id),
          projectName: project.name,
          email: detail.email,
          role: detail.role,
          invitedAt: detail.invitedAt,
          expiresAt: detail.expiresAt || null,
          status:
            detail.expiresAt && isInvitationExpired(detail.expiresAt) ? 'expired' : 'pending',
        })),
      )
      .sort((a, b) => new Date(b.invitedAt || 0) - new Date(a.invitedAt || 0));

    res.json({ ok: true, data });
  });

  // GET /api/dashboard/activity
  // Optional ?projectId= scopes the feed to a single project (the Activity
  // page's "Project" filter) — intersected with the acting user's own
  // permitted projects rather than trusted as-is, so a projectId for a
  // project the user isn't a member of just returns no rows instead of
  // leaking that project's activity.
  router.get('/activity', async (req, res) => {
    const actor = getActor(req);
    const projects = await resolveProjects(findMemberProjects ? actor.email : actor);
    const permitted = filterPermittedProjects(projects, actor, 'view_project');
    let projectIds = permitted.map((project) => String(project._id));

    const requestedProjectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    if (requestedProjectId) {
      projectIds = projectIds.filter((id) => id === requestedProjectId);
    }

    // Role-based visibility: owner/project manager and every contributor
    // role see every kind of entry (unchanged from before this map
    // existed); observers only see membership events, not task moves —
    // see ACTIVITY_VISIBILITY in projectPermissions.js. Looked up per
    // project, since the same person can hold a different role on two
    // different projects. `null` (no member record — only expected from
    // the bare `{ _id }` project stubs dashboard.test.js injects, which
    // have no `members` to find a role in) is treated as unrestricted
    // rather than guessed at.
    const roleByProjectId = new Map(
      permitted.map((project) => {
        const currentMember = findCurrentMember(project, actor);
        return [String(project._id), currentMember ? currentMember.role : null];
      }),
    );

    const ActivityLog = resolveActivityModel();
    if (!ActivityLog || !projectIds.length) return res.json({ ok: true, data: [] });

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
    const entries = await ActivityLog.find({ projectId: { $in: projectIds } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const data = entries
      .map((entry) => ({
        id: String(entry._id),
        verb: entry.verb,
        kind: entry.verb === 'joined_project' ? 'membership' : 'task',
        targetType: entry.targetType,
        // For a task-kind entry this is the task's own _id (see
        // server/utils/activityLog.js's callers) — Activity.jsx needs it to
        // link the row to that task on the board (openTaskOnBoard). Not
        // selected before #9 since nothing read it yet.
        targetId: entry.targetId ? String(entry.targetId) : null,
        targetTitle: entry.targetTitle,
        projectId: String(entry.projectId),
        projectName: entry.projectName,
        detail: entry.detail || '',
        actorEmail: entry.actorEmail,
        actorName: entry.actorName,
        inviterEmail: entry.inviterEmail || null,
        inviterName: entry.inviterName || null,
        createdAt: entry.createdAt,
        mine: entry.actorEmail === actor.email,
      }))
      .filter((entry) => {
        const role = roleByProjectId.get(entry.projectId);
        if (!role) return true;
        return getActivityVisibility(role).includes(entry.kind);
      });

    // The Activity page's "Project" filter scopes this to one project, but
    // used to give no hint that a role can narrow what's shown there (an
    // observer only ever sees membership events, never task moves) — so a
    // short list with no obvious cause just looked broken. Only meaningful
    // when the filter actually narrows to a single permitted project: `''`
    // ("All projects") mixes roles across projects, so there's no one role
    // to report. `null` (no member record, treated as unrestricted above)
    // reports as no role/no restriction rather than guessing one.
    const viewerRole = requestedProjectId && projectIds.includes(requestedProjectId)
      ? roleByProjectId.get(requestedProjectId) ?? null
      : null;
    const viewerActivityKinds = viewerRole ? getActivityVisibility(viewerRole) : null;

    res.json({ ok: true, data, viewerRole, viewerActivityKinds });
  });

  // GET /api/dashboard/mentions
  // Every comment, across every project the signed-in user belongs to,
  // whose `mentions` array names them (see TaskComment's schema and the
  // @-mention composer in TaskModal.jsx's comment section) — backs the
  // dashboard's "For you" → "Mentions" tab.
  router.get('/mentions', async (req, res) => {
    const actor = getActor(req);
    if (!actor.email) return res.json({ ok: true, data: [] });

    const projects = await resolveProjects(findMemberProjects ? actor.email : actor);
    const permitted = filterPermittedProjects(projects, actor, 'view_tasks');
    const projectIds = permitted.map((project) => String(project._id));

    const TaskComment = resolveCommentModel();
    if (!TaskComment || !projectIds.length) return res.json({ ok: true, data: [] });

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
    const comments = await TaskComment.find({
      projectId: { $in: projectIds },
      mentions: { $elemMatch: { memberId: actor.email } },
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    if (!comments.length) return res.json({ ok: true, data: [] });

    // Comments only store a taskId, not the task's title — looked up here
    // so each row has enough to show and to link straight back to that
    // task. Project names come from `permitted` (already fetched above),
    // not a second query.
    const Task = resolveTaskModel();
    const taskIds = [...new Set(comments.map((comment) => String(comment.taskId)))];
    const tasks = Task
      ? await Task.find({ _id: { $in: taskIds } }, 'title projectId').lean()
      : [];
    const taskById = new Map(tasks.map((task) => [String(task._id), task]));

    const projectNameById = new Map(
      permitted.map((project) => [String(project._id), project.name]),
    );

    const data = comments
      .map((comment) => {
        const task = taskById.get(String(comment.taskId));
        // The task this comment was on has since been deleted — nothing
        // left to link to, so drop the mention rather than show a dead row.
        if (!task) return null;
        const mention = comment.mentions.find((item) => item.memberId === actor.email);
        return {
          id: String(comment._id),
          taskId: String(comment.taskId),
          taskTitle: task.title,
          projectId: comment.projectId,
          projectName: projectNameById.get(comment.projectId) || 'Unknown project',
          authorName: comment.authorName,
          text: comment.text,
          mentionStart: mention?.start ?? 0,
          mentionEnd: mention?.end ?? 0,
          createdAt: comment.createdAt,
        };
      })
      .filter(Boolean);

    res.json({ ok: true, data });
  });

  // GET /api/dashboard/notifications
  // The header bell's feed. Every item is DERIVED live from existing
  // collections (there is no notifications collection):
  //   mention        — task comments mentioning me (same source as /mentions)
  //   invitation     — pending project invitations addressed to me
  //   deadline       — open tasks assigned to me due within 7 days (or overdue)
  //   assigned       — someone assigned a task to me (activity verb 'assigned',
  //                    detail = the assignee's email)
  //   joined_project — someone accepted an invitation I sent (inviterEmail = me)
  // Unread = item timestamp > req.user.notificationsSeenAt (null = all unread);
  // POST /notifications/seen stamps that field.
  router.get('/notifications', async (req, res) => {
    const actor = getActor(req);
    if (!actor.email) return res.json({ ok: true, data: { items: [], unseenCount: 0 } });

    const seenAt = req.user && req.user.notificationsSeenAt ? new Date(req.user.notificationsSeenAt) : null;
    const isUnread = (timestamp) => {
      if (!seenAt) return true;
      const at = timestamp ? new Date(timestamp) : null;
      return Boolean(at && at > seenAt);
    };

    const projects = await resolveProjects(findMemberProjects ? actor.email : actor);
    const permitted = filterPermittedProjects(projects, actor, 'view_tasks');
    const projectIds = permitted.map((project) => String(project._id));
    const projectNameById = new Map(permitted.map((project) => [String(project._id), project.name]));
    const items = [];

    // --- deadlines: my open tasks due soon / overdue (same window as /my-tasks)
    const Task = resolveTaskModel();
    const matchers = [...new Set([actor.id, actor.email].filter(Boolean))];
    const assigneeFilter = matchers.length === 1 ? matchers[0] : { $in: matchers };
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString().slice(0, 10);
    const weekIso = new Date(startOfToday.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    if (Task && projectIds.length) {
      const myTasks = await Task.find({
        projectId: { $in: projectIds },
        assigneeUserId: assigneeFilter,
        status: { $ne: 'done' },
        archived: { $ne: true },
        dueDate: { $ne: null },
      })
        .select('_id projectId title dueDate updatedAt')
        .lean();
      for (const task of myTasks) {
        if (!task.dueDate || task.dueDate > weekIso) continue; // future beyond a week
        items.push({
          id: `deadline:${task._id}`,
          type: 'deadline',
          title: task.title,
          detail: task.dueDate < todayIso ? 'overdue' : 'due_soon',
          projectName: projectNameById.get(task.projectId) || '',
          actorName: '',
          timestamp: task.updatedAt || null,
          unread: isUnread(task.updatedAt),
          taskId: String(task._id),
          projectId: String(task.projectId),
          commentId: null,
        });
      }
    }

    // --- mentions (same query as GET /mentions)
    const TaskComment = resolveCommentModel();
    if (TaskComment && projectIds.length) {
      const comments = await TaskComment.find({
        projectId: { $in: projectIds },
        mentions: { $elemMatch: { memberId: actor.email } },
      })
        .sort({ createdAt: -1 })
        .limit(25)
        .lean();
      if (comments.length && Task) {
        const taskIds = [...new Set(comments.map((comment) => String(comment.taskId)))];
        const tasksById = new Map(
          (await Task.find({ _id: { $in: taskIds } }, 'title').lean()).map((task) => [String(task._id), task]),
        );
        for (const comment of comments) {
          const task = tasksById.get(String(comment.taskId));
          if (!task) continue; // task deleted — dead row, drop the mention
          items.push({
            id: `mention:${comment._id}`,
            type: 'mention',
            title: task.title,
            detail: '',
            projectName: projectNameById.get(comment.projectId) || '',
            actorName: comment.authorName,
            timestamp: comment.createdAt,
            unread: isUnread(comment.createdAt),
            taskId: String(comment.taskId),
            projectId: String(comment.projectId),
            commentId: String(comment._id),
          });
        }
      }
    }

    // --- assignments to me + acceptances of invitations I sent (activity_log)
    const ActivityLog = resolveActivityModel();
    if (ActivityLog && projectIds.length) {
      const entries = await ActivityLog.find({
        projectId: { $in: projectIds },
        verb: { $in: ['assigned', 'joined_project'] },
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      for (const entry of entries) {
        if (entry.verb === 'assigned') {
          if (entry.detail !== actor.email || entry.actorEmail === actor.email) continue;
          items.push({
            id: `assigned:${entry._id}`,
            type: 'assigned',
            title: entry.targetTitle,
            detail: '',
            projectName: entry.projectName || '',
            actorName: entry.actorName,
            timestamp: entry.createdAt,
            unread: isUnread(entry.createdAt),
            taskId: entry.targetId,
            projectId: entry.projectId,
            commentId: null,
          });
        } else {
          if (entry.inviterEmail !== actor.email || entry.actorEmail === actor.email) continue;
          items.push({
            id: `joined:${entry._id}`,
            type: 'joined_project',
            title: entry.targetTitle,
            detail: entry.detail || '',
            projectName: entry.projectName || '',
            actorName: entry.actorName,
            timestamp: entry.createdAt,
            unread: isUnread(entry.createdAt),
            taskId: null,
            projectId: entry.projectId,
            commentId: null,
          });
        }
      }
    }

    // --- pending invitations addressed to me (skips expired, like /my-invitations)
    for (const project of await resolveInvitedProjects(actor)) {
      const detail = (project.inviteDetails || []).find((item) => item.email === actor.email);
      if (detail && detail.expiresAt && isInvitationExpired(detail.expiresAt)) continue;
      const timestamp = (detail && detail.invitedAt) || project.createdAt;
      const owner = (project.members || []).find((member) => member.role === 'owner');
      items.push({
        id: `invite:${project._id}`,
        type: 'invitation',
        title: project.name,
        detail: (detail && detail.role) || 'member',
        projectName: project.name,
        actorName: owner ? owner.name : '',
        timestamp,
        unread: isUnread(timestamp),
        taskId: null,
        projectId: String(project._id),
        commentId: null,
      });
    }

    items.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
    const unseenCount = items.filter((item) => item.unread).length;
    res.json({ ok: true, data: { items: items.slice(0, 50), unseenCount } });
  });

  // POST /api/dashboard/notifications/seen — "mark all as read".
  router.post('/notifications/seen', async (req, res) => {
    const seenAt = new Date();
    if (req.user && req.user._id) {
      await resolveUserModel().updateOne(
        { _id: req.user._id },
        { $set: { notificationsSeenAt: seenAt } },
      );
    }
    res.json({ ok: true, data: { seenAt: seenAt.toISOString() } });
  });

  function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
  }

  async function findInvitedProject(projectId, actorEmail) {
    if (!mongoose.isValidObjectId(projectId)) {
      throw httpError(400, 'That project id is not valid.');
    }
    const project = await Project.findById(projectId);
    if (!project) throw httpError(404, 'Project not found.');
    if (!project.invites.includes(actorEmail)) {
      throw httpError(409, "You don't have a pending invitation to this project.");
    }
    return project;
  }

  // POST /api/dashboard/my-invitations/:projectId/accept
  router.post('/my-invitations/:projectId/accept', async (req, res) => {
    const actor = getActor(req);
    const project = await findInvitedProject(req.params.projectId, actor.email);

    const detail = project.inviteDetails.find((item) => item.email === actor.email);
    if (detail?.expiresAt && isInvitationExpired(detail.expiresAt)) {
      throw httpError(400, 'This invitation has expired.');
    }
    const role = detail?.role || 'member';

    project.members.push({
      userId: actor.id,
      name: actor.name,
      email: actor.email,
      role,
      joinedAt: new Date(),
    });
    project.invites = project.invites.filter((email) => email !== actor.email);
    project.inviteDetails = project.inviteDetails.filter((item) => item.email !== actor.email);
    await project.save();

    res.json({ ok: true, data: { id: String(project._id), projectName: project.name, role } });

    const owner = project.members.find(
      (member) => member.role === 'owner' && member.email !== actor.email,
    );
    logActivity({
      projectId: String(project._id),
      projectName: project.name,
      verb: 'joined_project',
      targetType: 'project',
      targetId: String(project._id),
      targetTitle: project.name,
      detail: role,
      actorEmail: actor.email,
      actorName: actor.name,
      inviterEmail: owner?.email || null,
      inviterName: owner?.name || null,
    });
  });

  // POST /api/dashboard/my-invitations/:projectId/decline
  router.post('/my-invitations/:projectId/decline', async (req, res) => {
    const actor = getActor(req);
    const project = await findInvitedProject(req.params.projectId, actor.email);

    project.invites = project.invites.filter((email) => email !== actor.email);
    project.inviteDetails = project.inviteDetails.filter((item) => item.email !== actor.email);
    await project.save();

    res.json({ ok: true, data: { id: String(project._id), declined: true } });
  });

  // Unified error handler for dashboard routes.
  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (!err.status) console.error('Dashboard route error:', err);
    res.status(err.status || 500).json({
      ok: false,
      error: err.status ? err.message : 'Could not load dashboard statistics.',
    });
  });

  return router;
}

module.exports = createDashboardRouter;