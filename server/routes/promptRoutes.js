// server/routes/promptRoutes.js
// GET /api/projects/:projectId/prompts : the Prompt Library for one project.
// It only READS the tasks that Fontaine's Kanban board saves. It never writes to them,
// so there is one source of truth and nothing to keep in sync.
// The models are passed in (dependency injection, like the Kanban and dashboard routers),
// so the route can be tested without a real database.

const express = require('express');
const { summarisePrompts } = require('../utils/promptEntries');
const { findProjectForMember } = require('../utils/projectAccess');

function createPromptRouter({ ProjectModel, TaskModel } = {}) {
  // mergeParams lets this router see :projectId from the path it is mounted on in index.js.
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const Project = ProjectModel || require('../models/Project');
    const Task = TaskModel || require('../kanban/models').Task;

    // Only members can read a project's prompts (anyone else gets "not found").
    const project = await findProjectForMember(Project, req.params.projectId, req);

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