// server/routes/promptRoutes.js
// GET /api/projects/:projectId/prompts : the Prompt Library for one project.
// It only READS the tasks that Fontaine's Kanban board saves. It never writes to them,
// so there is one source of truth and nothing to keep in sync.
// The models are passed in (dependency injection, like the Kanban and dashboard routers),
// so the route can be tested without a real database.

const express = require('express');
const mongoose = require('mongoose');
const { summarisePrompts } = require('../utils/promptEntries');

// Same demo fallback as projectRoutes.js: when nobody is signed in, we act as the demo user.
const CURRENT_USER = { email: 'demo@example.com' };

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function createPromptRouter({ ProjectModel, TaskModel } = {}) {
  // mergeParams lets this router see :projectId from the path it is mounted on in index.js.
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const Project = ProjectModel || require('../models/Project');
    const Task = TaskModel || require('../kanban/models').Task;
    const { projectId } = req.params;

    if (!mongoose.isValidObjectId(projectId)) throw httpError(400, 'That project id is not valid.');

    // Only members can read a project's prompts. Anyone else gets the same "not found" as a missing project.
    const project = await Project.findById(projectId).lean();
    const email = req.user ? req.user.email : CURRENT_USER.email;
    if (!project || !project.members.some((member) => member.email === email)) {
      throw httpError(404, 'Project not found.');
    }

    // The board saves the project id as text on each task.
    const tasks = await Task.find({ projectId: String(project._id) }).lean();
    res.json({ ok: true, data: { projectName: project.name, ...summarisePrompts(tasks) } });
  });

  // Express 5 sends errors from async routes here. It needs all 4 arguments to count as an error handler.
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

module.exports = createPromptRouter;