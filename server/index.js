
/**
 * server/index.js — Express 5 + Mongoose 9 entry point.
 * Mounts middleware in order: CORS, JSON body parser, attachUser (JWT → req.user),
 * then every API router (auth, projects, members, kanban, dashboard, tasks),
 * then page routes returning live snapshot data for task pages,
 * and finally connects to MongoDB via MONGO_URI.
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-13 (origin branch UserDashboard, commit "Set up MERN starter project with Express, MongoDB, and React")
 * Contributors: Gustas Jarusevicius (5), c24059454 (2), Laurat Koki (2), c24059454 (2), Fontaine Wong (git author "Your Name") (2), Aiysha Asif (1)
 */

const express = require('express');

const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

// Project CRUD + membership + invites + archive/restore — added by Gustas Jarusevicius, 2026-11-15
const projectRoutes = require('./routes/projectRoutes');
// Dashboard aggregation: open / due-this-week / overdue task counts for the acting user — added by Laurat Koki, 2026-11-20
const createDashboardRouter = require('./routes/dashboardRoutes');
// Member list, invite (owner only), role update, remove, profile, assigned tasks — added by Aiysha Asif, 2026-11-19
const memberRoutes = require('./routes/memberRoutes');
const Project = require('./models/Project');
// Auth: signup, login, me, preferences, recent logins, forgot/reset password, OAuth — added by c24059454, 2026-11-17
const authRoutes = require('./routes/authRoutes');
const User = require('./models/User');
const { attachUser } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

// When a request carries "Authorization: Bearer ***", attach req.user.
// Must come before every API router (auth AND projects) so each can use it.
// Added by c24059454, 2026-11-17 (auth feature)
app.use(attachUser(User));

// Sign-in / sign-up API (tokens come back as { ok, data: { user, token } }).
// Mounted at /api/auth — added by c24059454, 2026-11-17
app.use('/api/auth', authRoutes);

// Project CRUD, listing, reorder, archive/restore, visit tracking, invites, orphan migration — added by Gustas Jarusevicius, 2026-11-15
app.use('/api/projects', projectRoutes);

// Member management scoped to a project — added by Aiysha Asif, 2026-11-19
app.use('/api/projects/:projectId/members', memberRoutes);

// Kanban board tasks & deliverables under a project — added by Fontaine Wong (git author "Your Name"), 2026-11-16
const createKanbanRouter = require('./kanban/router');
const kanbanModels = require('./kanban/models');
app.use('/api/projects/:projectId', createKanbanRouter(kanbanModels));
// Dashboard aggregation endpoint — added by Laurat Koki, 2026-11-20
app.use('/api/dashboard', createDashboardRouter());

// Shared snapshot of every visible project + every Kanban task, reused by the
// workspace /api/tasks endpoint and the task page routes below.
// Added by LegionerLeonid99, 2026-11-17 ("feat: add authentication, user preferences, and dashboard enhancements")
async function getWorkspaceSnapshot() {
  // All non-archived projects in sidebar order, lean (plain JS objects, faster).
  const [projects, rawUsers] = await Promise.all([
    Project.find({ archived: { $ne: true } })
      .sort({ order: 1, createdAt: 1 })
      .lean(),
    User.find().sort({ name: 1, email: 1 }),
  ]);
  // One-time migration: tasks seeded under the old hard-coded 'demo-project'
  // bucket are re-parented onto the first real project so they stay visible.
  if (projects.length > 0) {
    const targetId = String(projects[0]._id);
    await kanbanModels.Task.updateMany(
      { projectId: 'demo-project' },
      { $set: { projectId: targetId } },
    );
  }
  // id -> name lookup so each task can carry a human-readable projectName.
  const projectMap = new Map(projects.map((p) => [String(p._id), p.name]));
  const rawTasks = await kanbanModels.Task.find({}).sort({ createdAt: -1 }).lean();
  const tasks = rawTasks.map((t) => ({
    ...t,
    id: String(t._id), // client expects `id`, Mongo gives `_id`
    projectName:
      projectMap.get(String(t.projectId)) ||
      (t.projectId === 'demo-project' ? 'Demo Projects' : t.projectId),
  }));
  const formattedProjects = projects.map((p) => ({
    id: String(p._id),
    name: p.name,
    members: p.members || [],
  }));
  const users = rawUsers.map((u) => u.toPublic());
  return { tasks, projects: formattedProjects, users };
}

// GET /api/users — public list of database users for task assignee pickers.
// Returns only safe fields via User.toPublic() (never passwordHash or reset tokens).
app.get('/api/users', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  const users = await User.find().sort({ name: 1, email: 1 });
  res.json({ ok: true, data: users.map((u) => u.toPublic()) });
});

// GET /api/tasks — whole workspace snapshot (used by Tasks Items / Done / Due pages).
// 503 whenever Mongo is down so the client can show "database unavailable" instead of an empty board.
app.get('/api/tasks', async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ ok: false, error: 'Database is unavailable.' });
  }
  const data = await getWorkspaceSnapshot();
  res.json({ ok: true, data });
});

// POST /api/tasks — create a Kanban task from the board/Add-task dialog.
// Validates the title, then resolves which project the task belongs to:
// explicit id > project name lookup > first visible project > legacy 'demo-project'.
// Statuses 'open'/'closed' from older clients are mapped onto the 4 board stages.
// Schema validation errors come back as 400 with the message (no throw -> Express 5 forwards).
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

    // Caller gave only a name: match it against a visible (non-archived) project.
    if (!resolvedProjectId && resolvedProjectName) {
      const matched = await Project.findOne({
        name: resolvedProjectName,
        archived: { $ne: true },
      }).lean();
      if (matched) resolvedProjectId = String(matched._id);
    }
    // Still unresolved: fall back to the first project in sidebar order, or the
    // legacy 'demo-project' bucket when the database has no projects at all.
    if (!resolvedProjectId) {
      const firstProject = await Project.findOne({ archived: { $ne: true } })
        .sort({ order: 1, createdAt: 1 })
        .lean();
      if (firstProject) {
        resolvedProjectId = String(firstProject._id);
        resolvedProjectName = firstProject.name;
      } else {
        resolvedProjectId = 'demo-project';
      }
    } else if (!resolvedProjectName && mongoose.isValidObjectId(resolvedProjectId)) {
      // Id given but no name: look the name up so the response can display it.
      const proj = await Project.findById(resolvedProjectId).lean();
      if (proj) resolvedProjectName = proj.name;
    }

    // Normalise the stage: legacy aliases first, anything unknown lands in 'todo'.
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
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// PATCH /api/tasks/:taskId — partial update (drag between columns, edit fields).
// Each field is validated only when present; unknown/empty payloads get 400.
// runValidators keeps the schema's enum/length rules enforced on updates, and
// new:true returns the saved document so the client can update its card in place.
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
  const updated = await kanbanModels.Task.findByIdAndUpdate(
    req.params.taskId,
    { $set: updates },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) return res.status(404).json({ ok: false, error: 'Task not found.' });
  res.json({ ok: true, data: { ...updated, id: String(updated._id) } });
});

// DELETE /api/tasks/:taskId — remove a task card from the board.
// 404 when the id is valid but no longer exists (e.g. deleted in another tab).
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

// Bare server check — a plain-text liveness probe for the browser/terminal.
app.get('/', (req, res) => {
  res.send('Server is running');
});

// Connection to the MongoDB
// Starts in the background at boot; failures only log, so the API still boots
// without a database and every DB route answers 503 instead (readiness guards).
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));


//Error message from the server if not connected
// PORT comes from .env; 5001 is the team default the Vite client calls directly
// (no proxy configured — the server's CORS middleware allows http://localhost:5173).
const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Page routes — one per client page.
// Success envelope: { ok: true, data, meta } per AGENTS.md backend pattern.
// This page-registry feature — added by LegionerLeonid99, 2026-11-14
// ("feat: initialise Kanban board SPA client and Express server with UI components and pages").
// Each entry documents which client file implements the page; task pages additionally
// return live data so the API can be inspected straight from a browser tab.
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

// Register every entry in pageRoutes above as a GET endpoint.
pageRoutes.forEach((page) => {
  app.get(page.path, async (req, res) => {
    // The three task pages promise live data; other pages only get the static blurb.
    // The DB check avoids an unhandled Mongo error when the seed/server starts offline.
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


// GET /ping — database health probe.
// readyState 1 == "connected"; we also admin.ping() the server so a half-open
// socket still reports unhealthy. 503 tells the client (and the dev) Mongo is down.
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