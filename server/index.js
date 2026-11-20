
const express = require('express');

const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const projectRoutes = require('./routes/projectRoutes'); // ADDED by Gustas
const memberRoutes = require('./routes/memberRoutes'); // ADDED for Members backend

const app = express();
app.use(cors());
app.use(express.json());

const createKanbanRouter = require('./kanban/router');
const kanbanModels = require('./kanban/models');
app.use('/api/projects/:projectId', createKanbanRouter(kanbanModels));
app.use('/api/projects', projectRoutes); // ADDED by Gustas

// Register project and member routes
app.use('/api/projects', projectRoutes);
app.use('/api/projects/:projectId/members', memberRoutes);

app.get('/', (req, res) => {
  res.send('Server is running');
});

// Connection to the MongoDB
mongoose.connect(process.env.MONGO_URI, { dbName: 'group10' })
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));


//Error message from the server if not connected
const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Page routes — one per client page (placeholders until MongoDB models exist).
// Success envelope: { ok: true, data, meta } per AGENTS.md backend pattern.
const pageRoutes = [
  { path: '/Login', name: 'Login', component: 'client/src/pages/Login.jsx', note: 'Login page placeholder — authentication comes later.' },
  { path: '/TasksDone', name: 'Tasks Done', component: 'client/src/pages/TasksDone.jsx', note: 'TasksDone page placeholder — completed task list comes later.' },
  { path: '/TasksItems', name: 'Tasks Items', component: 'client/src/pages/TasksItems.jsx', note: 'TasksItems page placeholder — task list comes later.' },
  { path: '/TasksDue', name: 'Tasks Due', component: 'client/src/pages/TasksDue.jsx', note: 'TasksDue page placeholder — due task list comes later.' },
];

pageRoutes.forEach((page) => {
  app.get(page.path, (req, res) => {
    res.json({
      ok: true,
      data: { page: page.name, component: page.component, note: page.note },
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
