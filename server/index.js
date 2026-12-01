const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const projectRoutes = require('./routes/projectRoutes'); // ADDED by Gustas
const createDashboardRouter = require('./routes/dashboardRoutes');
const memberRoutes = require('./routes/memberRoutes'); // ADDED for Members backend
const createPromptRouter = require('./routes/promptRoutes'); // ADDED by Gustas: Prompt Library
const createAllPromptsRouter = require('./routes/allPromptsRoutes'); // ADDED by Gustas: Prompt Library of all projects
const createTaskArchiveRouter = require('./routes/taskArchiveRoutes'); // ADDED by Gustas: Task Archive
const createCodeRouter = require('./routes/codeRoutes');
const { ensureDefaultPromoCodes } = require('./utils/seedPromoCodes');

// SPRINT 3 - Secure invitation management.
const invitationRoutes = require('./routes/invitationRoutes');

// SPRINT 4 - Personal profile management.
const profileRoutes = require('./routes/profileRoutes');

const Project = require('./models/Project');
const authRoutes = require('./routes/authRoutes');
const User = require('./models/User');

// SPRINT 3 - Authentication, Role-Based Access Control, and Activity Logging.
const { attachUser, requireAuth } = require('./middleware/auth');
const { hasPermission } = require('./middleware/projectPermissions');
const { logActivity } = require('./utils/activityLog');
const emailService = require('./services/emailService');
const { startEmailReminderScheduler } = require('./jobs/emailReminderJob');
const devInboxRoutes = require('./routes/devInboxRoutes');
const httpError = require('./utils/httpError');
const { taskFields, STAGE_LABELS } = require('./kanban/validation');

const app = express();
const allowedOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  process.env.NODE_ENV === 'production' && allowedOrigins.length > 0
    ? cors({
        origin(origin, callback) {
          if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
            return callback(null, true);
          }
          return callback(httpError(403, 'Not allowed by CORS.'));
        },
      })
    : cors(),
);

// SPRINT 4 - Support profile picture uploads up to 2 MB.
app.use('/api/profile', express.json({ limit: '3mb' }));
app.use(express.json());

// When a request carries "Authorization: Bearer ***", attach req.user.
// Must come before every API router (auth AND projects) so each can use it.
app.use(attachUser(User));

// Sign-in / sign-up API (tokens come back as { ok, data: { user, token } }).
app.use('/api/auth', authRoutes);

// SPRINT 4 - Personal profile settings endpoints.
app.use('/api/profile', profileRoutes);

app.use('/api/projects', projectRoutes);
app.use('/api/projects/:projectId/members', memberRoutes);
app.use('/api/projects/:projectId/prompts', createPromptRouter());
app.use('/api/prompts', createAllPromptsRouter());
app.use('/api/projects/:projectId/archive', createTaskArchiveRouter());

// SPRINT 3 - Register secure invitation management endpoints.
app.use('/api/invitations', invitationRoutes);

const createKanbanRouter = require('./kanban/router');
const kanbanModels = require('./kanban/models');

app.use('/api/projects/:projectId', createKanbanRouter(kanbanModels));
app.use('/api/dashboard', createDashboardRouter());
app.use('/api/codes', createCodeRouter());
if (process.env.NODE_ENV !== 'production') {
  app.use('/dev/emails', devInboxRoutes);
}

// SPRINT 3 - Find the authenticated member of a project (matching userId first, email fallback).
function findCurrentMember(project, user) {
  const actorId = user._id ? String(user._id) : null;
  const actorEmail = user.email ? user.email.trim().toLowerCase() : null;
  return project.members.find(
    (member) =>
      (actorId && member.userId && String(member.userId) === actorId) ||
      (actorEmail && member.email && member.email.trim().toLowerCase() === actorEmail),
  );
}

// SPRINT 3 - Verify project membership and role permissions.
function checkProjectPermission(project, user, permission) {
  const member = findCurrentMember(project, user);

  if (!member) {
    throw httpError(403, 'You are not a member of this project.');
  }

  if (!hasPermission(member.role, permission)) {
    throw httpError(403, 'You do not have permission to perform this action.');
  }

  return member;
}

// Fire-and-forget activity logging for the global /api/tasks routes below.
async function logGlobalTaskActivity(req, verb, task, { detail = '' } = {}) {
  if (mongoose.connection.readyState !== 1 || !req.user) return;
  try {
    let projectName = task.projectName;
    if (!projectName && mongoose.isValidObjectId(task.projectId)) {
      const project = await Project.findById(task.projectId).select('name').lean();
      projectName = project?.name || task.projectId;
    }
    await logActivity({
      projectId: String(task.projectId),
      projectName: projectName || String(task.projectId),
      verb,
      targetType: 'task',
      targetId: String(task._id || task.id),
      targetTitle: task.title,
      detail,
      actorEmail: req.user.email,
      actorName: req.user.name,
    });
  } catch (err) {
    console.error('Failed to log task activity:', err.message);
  }
}

// SPRINT 3 - Only retrieve active projects belonging to the current user where they hold `permission`.
async function getAccessibleProjects(user, permission = 'view_tasks') {
  const actorId = user._id ? String(user._id) : null;
  const actorEmail = user.email ? user.email.trim().toLowerCase() : null;
  const orClauses = [
    ...(actorId ? [{ 'members.userId': actorId }] : []),
    ...(actorEmail ? [{ 'members.email': actorEmail }] : []),
  ];
  if (orClauses.length === 0) return [];

  const projects = await Project.find({
    $or: orClauses,
    archived: { $ne: true },
  })
    .sort({ order: 1, createdAt: 1 })
    .lean();

  return projects.filter((project) => {
    const member = findCurrentMember(project, user);
    return member && hasPermission(member.role, permission);
  });
}

// SPRINT 3 - Validate task assignments against registered project members.
function validateAssignee(project, assigneeUserId) {
  if (assigneeUserId === null) return;
  const target = String(assigneeUserId).trim();
  const targetLower = target.toLowerCase();

  const validMember = project.members.some(
    (member) =>
      (member.userId && String(member.userId) === target) ||
      (member.email && member.email.trim().toLowerCase() === targetLower),
  );

  if (!validMember) {
    throw httpError(400, 'The assignee must be a registered member of this project.');
  }
}

// SPRINT 3 - Retrieve a task only from an accessible project.
async function getAccessibleTask(taskId, user) {
  if (!mongoose.isValidObjectId(taskId)) {
    throw httpError(400, 'Invalid task ID.');
  }

  const projects = await getAccessibleProjects(user);
  const projectIds = projects.map((project) => String(project._id));

  const task = await kanbanModels.Task.findOne({
    _id: taskId,
    projectId: { $in: projectIds },
  }).lean();

  if (!task) {
    throw httpError(404, 'Task not found.');
  }

  const project = projects.find((item) => String(item._id) === String(task.projectId));

  return { task, project };
}

// SPRINT 3 - Workspace data scoped strictly to the authenticated user's accessible projects.
async function getWorkspaceSnapshot(user) {
  const projects = await getAccessibleProjects(user);
  const projectIds = projects.map((project) => String(project._id));
  const projectMap = new Map(projects.map((project) => [String(project._id), project.name]));

  const rawTasks = projectIds.length
    ? await kanbanModels.Task.find({
        projectId: { $in: projectIds },
        archived: { $ne: true },
      })
        .sort({ createdAt: -1 })
        .lean()
    : [];

  const tasks = rawTasks.map((task) => ({
    ...task,
    id: String(task._id),
    projectName: projectMap.get(String(task.projectId)),
  }));

  const formattedProjects = projects.map((project) => ({
    id: String(project._id),
    name: project.name,
  }));

  return {
    tasks,
    projects: formattedProjects,
  };
}

// GET /api/users — authenticated list of database users for task assignee pickers.
// Returns only safe fields via User.toPublic() (never passwordHash or reset tokens).
app.get('/api/users', requireAuth, async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  const users = await User.find().sort({ name: 1, email: 1 });
  res.json({ ok: true, data: users.map((u) => u.toPublic()) });
});

// SPRINT 3 - Protect all global task endpoints.
app.use('/api/tasks', requireAuth);

app.get('/api/tasks', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  const data = await getWorkspaceSnapshot(req.user);
  res.json({ ok: true, data });
});

app.post('/api/tasks', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  const {
    title,
    projectId,
    projectName,
    assignee,
    assigneeUserId,
    priority,
    dueDate,
    status,
    type,
    description,
  } = req.body || {};

  if (typeof title !== 'string' || !title.trim()) {
    throw httpError(400, 'Task title is required.');
  }

  // SPRINT 3 - Only select projects where the user can create tasks.
  const projects = await getAccessibleProjects(req.user, 'create_tasks');
  let project;

  if (projectId !== undefined && projectId !== '') {
    if (typeof projectId !== 'string' || !mongoose.isValidObjectId(projectId)) {
      throw httpError(400, 'Invalid project ID.');
    }
    project = projects.find((item) => String(item._id) === projectId);
  } else if (typeof projectName === 'string' && projectName.trim()) {
    const matches = projects.filter((item) => item.name === projectName.trim());
    if (matches.length > 1) {
      throw httpError(400, 'Multiple projects have this name. Select a project ID.');
    }
    project = matches[0];
  } else {
    project = projects[0];
  }

  if (!project) {
    throw httpError(403, 'You do not have permission to create tasks in this project.');
  }

  const member = checkProjectPermission(project, req.user, 'create_tasks');

  const mappedStatus =
    status === 'closed' ? 'done' : status === 'open' ? 'todo' : status;

  const taskInput = {
    title,
    description,
    type,
    priority,
    status: mappedStatus,
    assigneeUserId: assigneeUserId !== undefined ? assigneeUserId : assignee,
    dueDate,
  };

  const fields = taskFields(
    Object.fromEntries(
      Object.entries(taskInput).filter(([, value]) => value !== undefined),
    ),
  );

  if (fields.assigneeUserId && !hasPermission(member.role, 'assign_tasks')) {
    throw httpError(403, 'You do not have permission to assign tasks.');
  }

  validateAssignee(project, fields.assigneeUserId);

  const now = new Date();
  const created = await kanbanModels.Task.create({
    ...fields,
    projectId: String(project._id),
    createdDate: now.toISOString().slice(0, 10),
  });

  const obj = created.toObject();
  res.status(201).json({
    ok: true,
    data: {
      ...obj,
      id: String(obj._id),
      projectName: project.name,
    },
  });

  logGlobalTaskActivity(req, 'created', {
    ...obj,
    projectId: String(project._id),
    projectName: project.name,
  });
});

app.patch('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  const { task, project } = await getAccessibleTask(req.params.taskId, req.user);
  const member = findCurrentMember(project, req.user);

  const canEditAll = hasPermission(member.role, 'edit_all_tasks');
  const canEditOwn = hasPermission(member.role, 'edit_own_tasks');
  const canAssign = hasPermission(member.role, 'assign_tasks');

  if (!canEditAll && !canEditOwn && !canAssign) {
    throw httpError(403, 'You do not have permission to edit or assign tasks.');
  }

  const actorId = String(req.user._id);
  const actorEmail = req.user.email ? req.user.email.trim().toLowerCase() : null;
  const previousAssignee =
    task.assigneeUserId == null ? null : String(task.assigneeUserId);
  const isAssignedToCurrentUser =
    previousAssignee !== null &&
    (previousAssignee === actorId ||
      (actorEmail && previousAssignee.toLowerCase() === actorEmail));

  const body = req.body || {};
  const updates = {};
  const allowedFields = [
    'status',
    'title',
    'dueDate',
    'description',
    'type',
    'priority',
    'assigneeUserId',
  ];

  allowedFields.forEach((field) => {
    if (Object.hasOwn(body, field)) {
      updates[field] = body[field];
    }
  });

  if (updates.status === 'closed') updates.status = 'done';
  if (updates.status === 'open') updates.status = 'todo';

  const fields = taskFields(updates, true);
  const changedFields = {};

  for (const [key, value] of Object.entries(fields)) {
    const previousValue = task[key] ?? null;
    const nextValue = value ?? null;
    if (nextValue !== previousValue) {
      changedFields[key] = value;
    }
  }

  const assignmentChanged = Object.hasOwn(changedFields, 'assigneeUserId');
  const contentChanged = Object.keys(changedFields).some((key) => key !== 'assigneeUserId');

  if (contentChanged && !canEditAll && !(canEditOwn && isAssignedToCurrentUser)) {
    throw httpError(403, 'You can only edit the content of tasks assigned to you.');
  }

  if (assignmentChanged) {
    if (!canAssign) {
      throw httpError(403, 'You do not have permission to change task assignments.');
    }
    validateAssignee(project, changedFields.assigneeUserId);
  }

  if (!assignmentChanged && !contentChanged) {
    return res.json({
      ok: true,
      data: {
        ...task,
        id: String(task._id),
      },
    });
  }

  const query = {
    _id: req.params.taskId,
    projectId: String(project._id),
  };

  if (!canEditAll && contentChanged) {
    query.assigneeUserId = task.assigneeUserId;
  } else if (assignmentChanged) {
    query.assigneeUserId = previousAssignee;
  }

  const updated = await kanbanModels.Task.findOneAndUpdate(
    query,
    { $set: changedFields },
    { returnDocument: 'after', runValidators: true },
  ).lean();

  if (!updated) {
    return res.status(409).json({
      ok: false,
      error: 'The task has changed or is no longer available to you. Refresh and try again.',
    });
  }

  res.json({
    ok: true,
    data: {
      ...updated,
      id: String(updated._id),
    },
  });

  if (changedFields.status && changedFields.status !== task.status) {
    if (changedFields.status === 'done') logGlobalTaskActivity(req, 'marked_done', updated);
    else {
      logGlobalTaskActivity(req, 'moved', updated, {
        detail: STAGE_LABELS[changedFields.status] || changedFields.status,
      });
    }
  }
  if (Object.hasOwn(changedFields, 'description')) {
    logGlobalTaskActivity(req, 'updated_description', updated);
  }
  // Assignment notifications (see kanban/router.js PATCH): only when the
  // task gained a NEW assignee other than the acting user. This global
  // route stores the raw assignee value (member userId OR email, see
  // validateAssignee), so detail is canonicalized to the member's email —
  // the same key GET /api/dashboard/notifications matches on.
  if (assignmentChanged && updated.assigneeUserId) {
    const assigneeKey = String(updated.assigneeUserId);
    const assigneeMember = project.members.find(
      (member) =>
        (member.userId && String(member.userId) === assigneeKey) ||
        (member.email && member.email.trim().toLowerCase() === assigneeKey.toLowerCase()),
    );
    const assigneeEmail = assigneeMember?.email || assigneeKey;
    if (
      assigneeEmail !== previousAssignee &&
      assigneeEmail.toLowerCase() !== (actorEmail || '').toLowerCase()
    ) {
      logGlobalTaskActivity(req, 'assigned', updated, { detail: assigneeEmail });
      if (mongoose.connection.readyState === 1) {
        User.findOne({ email: assigneeEmail.trim().toLowerCase() })
          .lean()
          .then((assigneeUser) => {
            if (!assigneeUser) return null;
            return emailService.sendTaskAssignedEmail(assigneeUser, {
              actorName: req.user?.name || 'A teammate',
              taskTitle: updated.title,
              projectName: project?.name || 'your project',
              dueDate: updated.dueDate || null,
            });
          })
          .catch(() => {});
      }
    }
  }
});

// SPRINT 3 - Owners and Project Managers can delete any project task; Contributors only their own.
app.delete('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  const { project } = await getAccessibleTask(req.params.taskId, req.user);
  const member = findCurrentMember(project, req.user);

  const canDeleteAll = hasPermission(member.role, 'delete_tasks');
  const canDeleteOwn = hasPermission(member.role, 'delete_own_tasks');

  if (!canDeleteAll && !canDeleteOwn) {
    throw httpError(403, 'You do not have permission to delete tasks.');
  }

  const query = {
    _id: req.params.taskId,
    projectId: String(project._id),
  };

  if (!canDeleteAll) {
    const matchers = [
      String(req.user._id),
      req.user.email && req.user.email.trim().toLowerCase(),
    ].filter(Boolean);
    query.assigneeUserId = { $in: matchers };
  }

  const deleted = await kanbanModels.Task.findOneAndDelete(query).lean();

  if (!deleted) {
    return res.status(404).json({
      ok: false,
      error: 'Task not found or you do not have permission to delete it.',
    });
  }

  res.json({
    ok: true,
    data: {
      id: req.params.taskId,
    },
  });
});

app.get('/', (req, res) => {
  res.send('Server is running');
});

/**
 * Gives every account created before usernames existed a username
 * (User.handle), computed exactly like seed.js does: the local part of the
 * email, plus 2..9 (oldest accounts first) until the name is free. Runs on
 * every start, but only touches accounts that have no handle yet, so a user's
 * chosen or customised username never changes. Without this, older accounts
 * simply cannot sign in by username (see authRoutes /login).
 */
async function backfillUserHandles() {
  // NOTE: { handle: { $nin: [null, ''] } } would NOT match accounts whose
  // handle field is missing entirely (missing reads as null, which $nin then
  // excludes), so list the missing-value cases explicitly.
  const users = await User.find(
    { $or: [{ handle: null }, { handle: '' }, { handle: { $exists: false } }] },
    'email createdAt'
  ).sort({ createdAt: 1 });
  if (users.length === 0) return;

  const taken = new Set(
    (
      await User.find(
        { $nor: [{ handle: null }, { handle: '' }, { handle: { $exists: false } }] },
        'handle'
      ).distinct('handle')
    ).map((handle) => String(handle).toLowerCase())
  );

  const assigned = [];
  for (const user of users) {
    const base =
      (String(user.email).split('@')[0].toLowerCase().match(/^[a-z0-9._-]+/) || ['user'])[0].slice(0, 20) || 'user';
    let candidate = base;
    for (let suffix = 2; suffix < 10 && taken.has(candidate); suffix++) {
      candidate = `${base.slice(0, 18)}${suffix}`;
    }
    if (taken.has(candidate)) continue;
    taken.add(candidate);
    user.handle = candidate;
    assigned.push(user);
  }
  await Promise.all(assigned.map((user) => user.save()));
  if (assigned.length > 0) {
    console.log(`Usernames: filled in a username for ${assigned.length} existing account(s).`);
  }
}

// Connection to MongoDB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    ensureDefaultPromoCodes().catch((err) =>
      console.error('Promo code seed error:', err.message),
    );
    backfillUserHandles().catch((err) =>
      console.error('Username backfill error:', err.message),
    );
    startEmailReminderScheduler();
  })
  .catch((err) => console.error('MongoDB connection error:', err));

const PORT = process.env.PORT || 5001;

// Page routes — one per client page.
// Success envelope: { ok: true, data, meta } per AGENTS.md backend pattern.
const pageRoutes = [
  {
    path: '/Login',
    name: 'Login',
    component: 'client/src/pages/Login.jsx',
    note: 'Login page placeholder — authentication comes later.',
  },
  {
    path: '/Projects',
    name: 'Projects',
    component: 'client/src/pages/Projects.jsx',
    note: 'Projects overview and management page.',
  },
  {
    path: '/Kanban',
    name: 'Kanban Board',
    component: 'client/src/pages/KanbanDemo.jsx',
    note: 'Interactive Kanban board for project tasks and deliverables.',
  },
  {
    path: '/Members',
    name: 'Members',
    component: 'client/src/pages/Members.jsx',
    note: 'Project team members and roles management.',
  },
  {
    path: '/TasksItems',
    name: 'Tasks Items',
    component: 'client/src/pages/TasksItems.jsx',
    note: 'Open work items and scoped filter workspace.',
  },
  {
    path: '/TasksDue',
    name: 'Tasks Due',
    component: 'client/src/pages/TasksDue.jsx',
    note: 'Scheduled deadlines and overdue task tracker.',
  },
  {
    path: '/Preferences',
    name: 'Preferences',
    component: 'client/src/pages/Preferences.jsx',
    note: 'Accessibility contrast themes, keyboard shortcuts, and Kanban display preferences.',
  },
];

pageRoutes.forEach((page) => {
  const isTaskRoute = ['/TasksItems', '/TasksDue'].includes(page.path);
  const middleware = isTaskRoute ? [requireAuth] : [];

  app.get(page.path, ...middleware, async (req, res) => {
    const snapshot =
      isTaskRoute && mongoose.connection.readyState === 1
        ? await getWorkspaceSnapshot(req.user)
        : null;

    res.json({
      ok: true,
      data: {
        page: page.name,
        component: page.component,
        note: page.note,
        ...(snapshot
          ? {
              tasks: snapshot.tasks,
              projects: snapshot.projects,
            }
          : {}),
      },
      meta: {
        route: page.path,
        method: 'GET',
      },
    });
  });
});

app.get('/pages', (req, res) => {
  res.json({
    ok: true,
    data: pageRoutes.map(({ path, name }) => ({
      name,
      route: `http://localhost:${PORT}${path}`,
    })),
    meta: {
      count: pageRoutes.length,
    },
  });
});

app.get('/ping', async (req, res) => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return res.status(503).json({
      ok: false,
      error: 'MongoDB not connected',
    });
  }

  try {
    const result = await mongoose.connection.db.admin().ping();
    res.json({
      ok: result.ok === 1,
      result,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err.message,
    });
  }
});

// SPRINT 3 - Central error handling for global routes.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  const status =
    error.status ||
    (error.name === 'ValidationError' ? 400 : error.code === 11000 ? 409 : 500);

  if (status === 500) {
    console.error('Server route error:', error);
  }

  res.status(status).json({
    ok: false,
    error: status === 500 ? 'Something went wrong on the server.' : error.message,
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  if (process.env.NODE_ENV !== 'production') {
    console.log(`Local Dev Inbox: http://localhost:${PORT}/dev/emails`);
  }
});