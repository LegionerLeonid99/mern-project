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
const Project = require('./models/Project');
const authRoutes = require('./routes/authRoutes');
const User = require('./models/User');
const { attachUser } = require('./middleware/auth');
const { logActivity } = require('./utils/activityLog');
const { STAGE_LABELS } = require('./kanban/validation');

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
app.use('/api/projects/:projectId/prompts', createPromptRouter());
app.use('/api/prompts', createAllPromptsRouter());
app.use('/api/projects/:projectId/archive', createTaskArchiveRouter());

const createKanbanRouter = require('./kanban/router');
const kanbanModels = require('./kanban/models');
app.use('/api/projects/:projectId', createKanbanRouter(kanbanModels));
app.use('/api/dashboard', createDashboardRouter());

// TEMPORARY fallback: same as projectRoutes.js — when no one is signed in,
// act as this demo user rather than showing nothing or erroring.
const CURRENT_USER_EMAIL = 'demo@example.com';
function userEmail(req) {
  return req.user ? req.user.email : CURRENT_USER_EMAIL;
}
function userName(req) {
  return req.user ? req.user.name : 'Demo User';
}

// Fire-and-forget activity logging for the two task routes below (mirrors
// server/kanban/router.js's own logTaskActivity — this is the OTHER place
// task mutations happen: TaskWorkspace.jsx's "create work item" dialog and
// status toggle call these global routes, not the per-project Kanban
// board ones). projectId here is always a real ObjectId string (resolved
// above in POST, or read straight off the task in PATCH).
async function logGlobalTaskActivity(req, verb, task, { detail = '' } = {}) {
  if (mongoose.connection.readyState !== 1) return;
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
      actorEmail: userEmail(req),
      actorName: userName(req),
    });
  } catch (err) {
    console.error('Failed to log task activity:', err.message);
  }
}

async function getWorkspaceSnapshot(email) {
  // One-off cleanup, kept global rather than scoped to one user: links any
  // leftover seed tasks still on the placeholder "demo-project" id to a
  // real project, so they don't linger invisible to everyone. This doesn't
  // affect who can see what below.
  const anyProject = await Project.findOne({ archived: { $ne: true } })
    .sort({ order: 1, createdAt: 1 })
    .lean();
  if (anyProject) {
    await kanbanModels.Task.updateMany(
      { projectId: 'demo-project' },
      { $set: { projectId: String(anyProject._id) } },
    );
  }

  // Scoped to the acting user's own projects (same membership rule as
  // GET /api/projects) — this endpoint used to return every task in the
  // whole database to anyone signed in, which is why a brand-new account
  // could see other people's project tasks here.
  const myProjects = await Project.find({ archived: { $ne: true }, 'members.email': email })
    .sort({ order: 1, createdAt: 1 })
    .lean();
  const projectMap = new Map(myProjects.map((p) => [String(p._id), p.name]));
  const myProjectIds = myProjects.map((p) => String(p._id));
  const rawTasks = await kanbanModels.Task.find({ projectId: { $in: myProjectIds } })
    .sort({ createdAt: -1 })
    .lean();
  const tasks = rawTasks.map((t) => ({
    ...t,
    id: String(t._id),
    projectName: projectMap.get(String(t.projectId)) || t.projectId,
  }));
  const formattedProjects = myProjects.map((p) => ({
    id: String(p._id),
    name: p.name,
  }));
  return { tasks, projects: formattedProjects };
}

app.get('/api/tasks', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  const data = await getWorkspaceSnapshot(userEmail(req));
  res.json({ ok: true, data });
});

app.post('/api/tasks', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  try {
    const { title, projectId, projectName, assignee, dueDate, status, type, description } =
      req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ ok: false, error: 'Task title is required.' });
    }
    let resolvedProjectId =
      typeof projectId === 'string' && projectId.trim() ? projectId.trim() : '';
    let resolvedProjectName = typeof projectName === 'string' ? projectName.trim() : '';

    if (!resolvedProjectId && resolvedProjectName) {
      // Matched by name within the acting user's own projects only — a name
      // match against the whole workspace could silently attach the new
      // task to a project that belongs to someone else entirely.
      const matched = await Project.findOne({
        name: resolvedProjectName,
        archived: { $ne: true },
        'members.email': userEmail(req),
      }).lean();
      if (matched) resolvedProjectId = String(matched._id);
    }
    if (!resolvedProjectId) {
      // Same reasoning: the "first project" fallback must come from the
      // acting user's own projects, not the first project in the whole
      // database (which this used to do).
      const firstProject = await Project.findOne({
        archived: { $ne: true },
        'members.email': userEmail(req),
      })
        .sort({ order: 1, createdAt: 1 })
        .lean();
      if (firstProject) {
        resolvedProjectId = String(firstProject._id);
        resolvedProjectName = firstProject.name;
      } else {
        resolvedProjectId = 'demo-project';
      }
    } else if (!resolvedProjectName && mongoose.isValidObjectId(resolvedProjectId)) {
      const proj = await Project.findById(resolvedProjectId).lean();
      if (proj) resolvedProjectName = proj.name;
    }

    const validStatuses = ['todo', 'in-progress', 'review', 'done'];
    const mappedStatus = status === 'closed' ? 'done' : status === 'open' ? 'todo' : status;
    const finalStatus = validStatuses.includes(mappedStatus) ? mappedStatus : 'todo';
    const now = new Date();
    const created = await kanbanModels.Task.create({
      projectId: resolvedProjectId,
      title: title.trim().slice(0, 200),
      description: typeof description === 'string' ? description : '',
      type: type === 'bug' ? 'bug' : 'feature',
      status: finalStatus,
      assigneeUserId: typeof assignee === 'string' && assignee.trim() ? assignee.trim() : null,
      dueDate:
        typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null,
      createdDate: now.toISOString().slice(0, 10),
    });
    const obj = created.toObject();
    res.status(201).json({
      ok: true,
      data: {
        ...obj,
        id: String(obj._id),
        projectName: resolvedProjectName || obj.projectId,
      },
    });
    logGlobalTaskActivity(req, 'created', {
      ...obj,
      projectId: resolvedProjectId,
      projectName: resolvedProjectName,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.patch('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  if (!mongoose.isValidObjectId(req.params.taskId)) {
    return res.status(400).json({ ok: false, error: 'Invalid task ID.' });
  }
  const updates = {};
  const { status, title, dueDate, description, type, assigneeUserId } = req.body || {};
  const validStatuses = ['todo', 'in-progress', 'review', 'done'];
  if (status !== undefined) {
    const mapped = status === 'closed' ? 'done' : status === 'open' ? 'todo' : status;
    if (!validStatuses.includes(mapped)) {
      return res.status(400).json({ ok: false, error: 'Invalid status.' });
    }
    updates.status = mapped;
  }
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ ok: false, error: 'Title must be non-empty text.' });
    }
    updates.title = title.trim().slice(0, 200);
  }
  if (dueDate !== undefined) {
    updates.dueDate =
      typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null;
  }
  if (description !== undefined && typeof description === 'string') {
    updates.description = description;
  }
  if (type !== undefined && ['feature', 'bug'].includes(type)) {
    updates.type = type;
  }
  if (assigneeUserId !== undefined) {
    updates.assigneeUserId =
      typeof assigneeUserId === 'string' && assigneeUserId.trim() ? assigneeUserId.trim() : null;
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ ok: false, error: 'No valid fields supplied.' });
  }
  const previous = await kanbanModels.Task.findById(req.params.taskId).lean();
  if (!previous) return res.status(404).json({ ok: false, error: 'Task not found.' });
  const updated = await kanbanModels.Task.findByIdAndUpdate(
    req.params.taskId,
    { $set: updates },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) return res.status(404).json({ ok: false, error: 'Task not found.' });
  res.json({ ok: true, data: { ...updated, id: String(updated._id) } });
  if (updates.status && updates.status !== previous.status) {
    if (updates.status === 'done') logGlobalTaskActivity(req, 'marked_done', updated);
    else logGlobalTaskActivity(req, 'moved', updated, { detail: STAGE_LABELS[updates.status] || updates.status });
  }
  if (updates.description !== undefined && updates.description !== previous.description) {
    logGlobalTaskActivity(req, 'updated_description', updated);
  }
});

app.delete('/api/tasks/:taskId', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  if (!mongoose.isValidObjectId(req.params.taskId)) {
    return res.status(400).json({ ok: false, error: 'Invalid task ID.' });
  }
  const deleted = await kanbanModels.Task.findByIdAndDelete(req.params.taskId).lean();
  if (!deleted) return res.status(404).json({ ok: false, error: 'Task not found.' });
  res.json({ ok: true, data: { id: req.params.taskId } });
});

app.get('/', (req, res) => {
  res.send('Server is running');
});

// Connection to the MongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));


//Error message from the server if not connected
const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Page routes — one per client page.
// Success envelope: { ok: true, data, meta } per AGENTS.md backend pattern.
const pageRoutes = [
  { path: '/Login', name: 'Login', component: 'client/src/pages/Login.jsx', note: 'Login page placeholder — authentication comes later.' },
  { path: '/Projects', name: 'Projects', component: 'client/src/pages/Projects.jsx', note: 'Projects overview and management page.' },
  { path: '/Kanban', name: 'Kanban Board', component: 'client/src/pages/KanbanDemo.jsx', note: 'Interactive Kanban board for project tasks and deliverables.' },
  { path: '/Members', name: 'Members', component: 'client/src/pages/Members.jsx', note: 'Project team members and roles management.' },
  { path: '/TasksDone', name: 'Tasks Done', component: 'client/src/pages/TasksDone.jsx', note: 'Completed work items and closed task history.' },
  { path: '/TasksItems', name: 'Tasks Items', component: 'client/src/pages/TasksItems.jsx', note: 'Open work items and scoped filter workspace.' },
  { path: '/TasksDue', name: 'Tasks Due', component: 'client/src/pages/TasksDue.jsx', note: 'Scheduled deadlines and overdue task tracker.' },
  { path: '/Preferences', name: 'Preferences', component: 'client/src/pages/Preferences.jsx', note: 'Accessibility contrast themes, keyboard shortcuts, and Kanban display preferences.' },
];

pageRoutes.forEach((page) => {
  app.get(page.path, async (req, res) => {
    const isTaskRoute = ['/TasksDone', '/TasksItems', '/TasksDue'].includes(page.path);
    const snapshot =
      isTaskRoute && mongoose.connection.readyState === 1 ? await getWorkspaceSnapshot() : null;
    res.json({
      ok: true,
      data: {
        page: page.name,
        component: page.component,
        note: page.note,
        ...(snapshot ? { tasks: snapshot.tasks, projects: snapshot.projects } : {}),
      },
      meta: { route: page.path, method: 'GET' },
    });
  });
});

// List all registered page routes (handy for testing).
app.get('/pages', (req, res) => {
  res.json({
    ok: true,
    data: pageRoutes.map(({ path, name }) => ({ name, route: `http://localhost:${PORT}${path}` })),
    meta: { count: pageRoutes.length },
  });
});


app.get('/ping', async (req, res) => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return res.status(503).json({ ok: false, error: 'MongoDB not connected' });
  }

  try {
    const result = await mongoose.connection.db.admin().ping();
    res.json({ ok: result.ok === 1, result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});