// server/routes/promptRoutes.js
// GET /api/projects/:projectId/prompts : the Prompt Library for one project.
// It only READS the tasks that Fontaine's Kanban board saves. It never writes to them,
// so there is one source of truth and nothing to keep in sync.
// Deleting a prompt uses Fontaine's existing route (DELETE .../tasks/:taskId/prompt-records/:id).
// Each prompt here only says "canDelete", so the page can hide a button that would not work.
// The models are passed in (dependency injection, like the Kanban and dashboard routers),
// so the route can be tested without a real database.

const express = require('express');
const { summarisePrompts } = require('../utils/promptEntries');
const { findProjectForMember, canDeletePrompt } = require('../utils/projectAccess');
const { libraryRecordsOnly } = require('../kanban/promptRecordFilters');

function createPromptRouter({ ProjectModel, TaskModel, PromptRecordModel } = {}) {
  // mergeParams lets this router see :projectId from the path it is mounted on in index.js.
  const router = express.Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const Project = ProjectModel || require('../models/Project');
    const kanbanModels = require('../kanban/models');
    const Task = TaskModel || kanbanModels.Task;
    const PromptRecord = PromptRecordModel || kanbanModels.TaskPromptRecord;

    // Only members can read a project's prompts (anyone else gets "not found").
    const project = await findProjectForMember(Project, req.params.projectId, req);

    // The board saves the project id as text on each task.
    const tasks = await Task.find({ projectId: String(project._id) }).lean();
    const taskIds = tasks.map((task) => task._id);
    const records = taskIds.length
      ? await PromptRecord.find({ projectId: String(project._id), taskId: { $in: taskIds }, ...libraryRecordsOnly }).lean()
      : [];

    const { prompts, stats } = summarisePrompts(tasks, records);
    res.json({
      ok: true,
      data: {
        projectName: project.name,
        prompts: prompts.map((prompt) => ({ ...prompt, canDelete: canDeletePrompt(project, prompt.authorId, req) })),
        stats,
      },
    });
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