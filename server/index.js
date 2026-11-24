const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const projectRoutes = require('./routes/projectRoutes'); // ADDED by Gustas
const createDashboardRouter = require('./routes/dashboardRoutes');
const memberRoutes = require('./routes/memberRoutes'); // ADDED for Members backend

// SPRINT 3 - Secure invitation management.
const invitationRoutes = require('./routes/invitationRoutes');

const Project = require('./models/Project');
const authRoutes = require('./routes/authRoutes');
const User = require('./models/User');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { attachUser, requireAuth } = require('./middleware/auth');
const { hasPermission } = require('./middleware/projectPermissions');

const app = express();
app.use(cors());
app.use(express.json());

// When a request carries "Authorization: Bearer ***", attach req.user.
// Must come before every API router (auth AND projects) so each can use it.
app.use(attachUser(User));

// Sign-in / sign-up API (tokens come back as { ok, data: { user, token } }).
app.use('/api/auth', authRoutes);

app.use('/api/projects', projectRoutes);
app.use('/api/projects/:projectId/members', memberRoutes);

// SPRINT 3 - Register secure invitation management endpoints.
app.use('/api/invitations', invitationRoutes);

const createKanbanRouter = require('./kanban/router');
const kanbanModels = require('./kanban/models');

// SPRINT 3 - Reuse the existing Kanban task validation.
const { taskFields } = require('./kanban/validation');

app.use('/api/projects/:projectId', createKanbanRouter(kanbanModels));
app.use('/api/dashboard', createDashboardRouter());

// SPRINT 3 - Consistent HTTP errors for global task routes.
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// SPRINT 3 - Find the authenticated member of a project.
function findCurrentMember(project, user) {
  return project.members.find(
    (member) =>
      member.userId &&
      String(member.userId) === String(user._id)
  );
}

// SPRINT 3 - Verify project membership and role permissions.
function checkProjectPermission(project, user, permission) {
  const member = findCurrentMember(project, user);

  if (!member) {
    throw httpError(
      403,
      'You are not a member of this project.'
    );
  }

  if (!hasPermission(member.role, permission)) {
    throw httpError(
      403,
      'You do not have permission to perform this action.'
    );
  }

  return member;
}

// SPRINT 3 - Only retrieve projects belonging to the current user.
async function getAccessibleProjects(user, permission = 'view_tasks') {
  const projects = await Project.find({
    'members.userId': String(user._id),
    archived: { $ne: true },
  })
    .sort({ order: 1, createdAt: 1 })
    .lean();

  return projects.filter((project) => {
    const member = findCurrentMember(project, user);

    return member && hasPermission(member.role, permission);
  });
}

// SPRINT 3 - Validate task assignments using registered member IDs.
function validateAssignee(project, assigneeUserId) {
  if (assigneeUserId === null) return;

  const validMember = project.members.some(
    (member) =>
      member.userId &&
      String(member.userId) === String(assigneeUserId)
  );

  if (!validMember) {
    throw httpError(
      400,
      'The assignee must be a registered member of this project.'
    );
  }
}

// SPRINT 3 - Retrieve a task only from an accessible project.
async function getAccessibleTask(taskId, user) {
  if (!mongoose.isValidObjectId(taskId)) {
    throw httpError(400, 'Invalid task ID.');
  }

  const projects = await getAccessibleProjects(user);

  const projectIds = projects.map(
    (project) => String(project._id)
  );

  const task = await kanbanModels.Task.findOne({
    _id: taskId,
    projectId: { $in: projectIds },
  }).lean();

  if (!task) {
    throw httpError(404, 'Task not found.');
  }

  const project = projects.find(
    (item) => String(item._id) === String(task.projectId)
  );

  return { task, project };
}

// SPRINT 3 - Workspace data is now scoped to the authenticated user.
// Removed automatic migration of demo tasks into the first project.
// Reading workspace data must not modify database records.
async function getWorkspaceSnapshot(user) {
  const projects = await getAccessibleProjects(user);

  const projectIds = projects.map(
    (project) => String(project._id)
  );

  const projectMap = new Map(
    projects.map((project) => [
      String(project._id),
      project.name,
    ])
  );

  const rawTasks = await kanbanModels.Task.find({
    projectId: { $in: projectIds },
  })
    .sort({ createdAt: -1 })
    .lean();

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
    dueDate,
    status,
    type,
    description,
  } = req.body || {};

  if (typeof title !== 'string' || !title.trim()) {
    throw httpError(400, 'Task title is required.');
  }

  // SPRINT 3 - Only select projects where the user can create tasks.
  const projects = await getAccessibleProjects(
    req.user,
    'create_tasks'
  );

  let project;

  if (projectId !== undefined && projectId !== '') {
    if (
      typeof projectId !== 'string' ||
      !mongoose.isValidObjectId(projectId)
    ) {
      throw httpError(400, 'Invalid project ID.');
    }

    project = projects.find(
      (item) => String(item._id) === projectId
    );
  } else if (
    typeof projectName === 'string' &&
    projectName.trim()
  ) {
    const matches = projects.filter(
      (item) => item.name === projectName.trim()
    );

    if (matches.length > 1) {
      throw httpError(
        400,
        'Multiple projects have this name. Select a project ID.'
      );
    }

    project = matches[0];
  } else {
    // Preserve the existing default project behaviour,
    // but only for projects the user is authorised to use.
    project = projects[0];
  }

  if (!project) {
    throw httpError(
      403,
      'You do not have permission to create tasks in this project.'
    );
  }

  const member = checkProjectPermission(
    project,
    req.user,
    'create_tasks'
  );

  // Preserve the existing open/closed status compatibility.
  const mappedStatus =
    status === 'closed'
      ? 'done'
      : status === 'open'
        ? 'todo'
        : status;

  const taskInput = {
    title,
    description,
    type,
    status: mappedStatus,
    assigneeUserId:
      assigneeUserId !== undefined
        ? assigneeUserId
        : assignee,
    dueDate,
  };

  // SPRINT 3 - Remove undefined optional fields so that
  // the existing task validator can apply its defaults.
  const fields = taskFields(
    Object.fromEntries(
      Object.entries(taskInput).filter(
        ([, value]) => value !== undefined
      )
    )
  );

  // SPRINT 3 - All authorised contributors, Project Managers
  // and Owners can assign tasks during creation.
  if (
    fields.assigneeUserId &&
    !hasPermission(member.role, 'assign_tasks')
  ) {
    throw httpError(
      403,
      'You do not have permission to assign tasks.'
    );
  }

  // SPRINT 3 - Only registered project members can receive tasks.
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
});

app.patch('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  // SPRINT 3 - Retrieve the task and its authorised project.
  const { task, project } = await getAccessibleTask(
    req.params.taskId,
    req.user
  );

  const member = findCurrentMember(project, req.user);

  const canEditAll = hasPermission(
    member.role,
    'edit_all_tasks'
  );

  const canEditOwn = hasPermission(
    member.role,
    'edit_own_tasks'
  );

  // SPRINT 3 - Assignment is independent of task content editing.
  const canAssign = hasPermission(
    member.role,
    'assign_tasks'
  );

  // SPRINT 3 - Observers cannot edit or assign tasks.
  if (!canEditAll && !canEditOwn && !canAssign) {
    throw httpError(
      403,
      'You do not have permission to edit or assign tasks.'
    );
  }

  const actorId = String(req.user._id);

  const previousAssignee =
    task.assigneeUserId == null
      ? null
      : String(task.assigneeUserId);

  const isAssignedToCurrentUser =
    previousAssignee === actorId;

  const body = req.body || {};

  // Preserve the existing task fields supported by this endpoint.
  const updates = {};

  const allowedFields = [
    'status',
    'title',
    'dueDate',
    'description',
    'type',
    'assigneeUserId',
  ];

  allowedFields.forEach((field) => {
    if (Object.hasOwn(body, field)) {
      updates[field] = body[field];
    }
  });

  if (updates.status === 'closed') {
    updates.status = 'done';
  }

  if (updates.status === 'open') {
    updates.status = 'todo';
  }

  const fields = taskFields(updates, true);

  // SPRINT 3 - Identify fields that have actually changed.
  // This supports existing forms that submit unchanged fields
  // alongside fields that the user has modified.
  const changedFields = {};

  for (const [key, value] of Object.entries(fields)) {
    const previousValue = task[key] ?? null;
    const nextValue = value ?? null;

    if (nextValue !== previousValue) {
      changedFields[key] = value;
    }
  }

  // SPRINT 3 - Separate assignment changes from content changes.
  const assignmentChanged = Object.hasOwn(
    changedFields,
    'assigneeUserId'
  );

  const contentChanged = Object.keys(changedFields).some(
    (key) => key !== 'assigneeUserId'
  );

  // SPRINT 3 - Contributors can only edit the content of
  // tasks already assigned to them before the request.
  // Assigning a task to themselves in the same request does
  // not grant permission to edit protected task content.
  if (
    contentChanged &&
    !canEditAll &&
    !(canEditOwn && isAssignedToCurrentUser)
  ) {
    throw httpError(
      403,
      'You can only edit the content of tasks assigned to you.'
    );
  }

  // SPRINT 3 - Assignment changes require separate permission.
  // Contributors can assign and reassign tasks even when
  // those tasks are currently assigned to another member.
  if (assignmentChanged) {
    if (!canAssign) {
      throw httpError(
        403,
        'You do not have permission to change task assignments.'
      );
    }

    // SPRINT 3 - Prevent assignments outside the project.
    validateAssignee(
      project,
      changedFields.assigneeUserId
    );
  }

  // SPRINT 3 - Avoid unnecessary database writes.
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

  // SPRINT 3 - Prevent editing if the task has been reassigned.
  if (!canEditAll && contentChanged) {
    query.assigneeUserId = actorId;
  } else if (assignmentChanged) {
    // SPRINT 3 - Prevent concurrent assignment changes
    // from silently overwriting a more recent assignment.
    query.assigneeUserId = previousAssignee;
  }

  const updated = await kanbanModels.Task.findOneAndUpdate(
    query,
    { $set: changedFields },
    { new: true, runValidators: true }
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
});

// SPRINT 3 - Owners and Project Managers can delete any project task.
// Contributors can delete only tasks assigned to themselves.
// Observers cannot delete tasks.
app.delete('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      ok: false,
      error: 'Database is unavailable.',
    });
  }

  // SPRINT 3 - Verify authenticated project membership.
  const { project } = await getAccessibleTask(
    req.params.taskId,
    req.user
  );

  const member = findCurrentMember(project, req.user);

  const canDeleteAll = hasPermission(
    member.role,
    'delete_tasks'
  );

  const canDeleteOwn = hasPermission(
    member.role,
    'delete_own_tasks'
  );

  // SPRINT 3 - Deny Observers and unauthorised roles.
  if (!canDeleteAll && !canDeleteOwn) {
    throw httpError(
      403,
      'You do not have permission to delete tasks.'
    );
  }

  // SPRINT 3 - Scope deletion to this project.
  const query = {
    _id: req.params.taskId,
    projectId: String(project._id),
  };

  // SPRINT 3 - Enforce task ownership inside the database query.
  if (!canDeleteAll) {
    query.assigneeUserId = String(req.user._id);
  }

  const deleted = await kanbanModels.Task.findOneAndDelete(
    query
  ).lean();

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

// Connection to the MongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

// Error message from the server if not connected
const PORT = process.env.PORT || 5001;

// Page routes â€” one per client page.
// Success envelope: { ok: true, data, meta } per AGENTS.md backend pattern.
const pageRoutes = [
  {
    path: '/Login',
    name: 'Login',
    component: 'client/src/pages/Login.jsx',
    note: 'Login page placeholder â€” authentication comes later.',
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
    path: '/TasksDone',
    name: 'Tasks Done',
    component: 'client/src/pages/TasksDone.jsx',
    note: 'Completed work items and closed task history.',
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
  const isTaskRoute = [
    '/TasksDone',
    '/TasksItems',
    '/TasksDue',
  ].includes(page.path);

  // SPRINT 3 - Protect page routes that also expose task data.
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

// List all registered page routes (handy for testing).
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
  if (
    mongoose.connection.readyState !== 1 ||
    !mongoose.connection.db
  ) {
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
    (error.name === 'ValidationError'
      ? 400
      : error.code === 11000
        ? 409
        : 500);

  if (status === 500) {
    console.error('Server route error:', error);
  }

  res.status(status).json({
    ok: false,
    error:
      status === 500
        ? 'Something went wrong on the server.'
        : error.message,
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});