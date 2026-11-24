// server/routes/allPromptsRoutes.js
// GET /api/prompts : the Prompt Library of ALL the projects the signed-in user is a member of.
// Like the per-project route, it only READS the tasks of the Kanban board and never writes to them.
// The models are passed in (dependency injection), so the route can be tested without a real database.

const express = require('express');
const { summariseAllPrompts } = require('../utils/promptEntries');
const { actorEmail } = require('../utils/projectAccess');

function createAllPromptsRouter({ ProjectModel, TaskModel } = {}) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const Project = ProjectModel || require('../models/Project');
    const Task = TaskModel || require('../kanban/models').Task;

    // Only the projects the person is a member of (archived ones too, their prompts are still worth finding).
    const projects = await Project.find({ 'members.email': actorEmail(req) }).lean();

    // The board saves the project id as text on each task. No projects means no tasks to look up.
    const tasks = projects.length
      ? await Task.find({ projectId: { $in: projects.map((project) => String(project._id)) } }).lean()
      : [];
    res.json({ ok: true, data: summariseAllPrompts(projects, tasks) });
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

module.exports = createAllPromptsRouter;