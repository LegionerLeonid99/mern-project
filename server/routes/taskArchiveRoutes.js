// server/routes/taskArchiveRoutes.js
// The Task Archive of one project, mounted at /api/projects/:projectId/archive.
//   GET                    : the archived tasks (and how many Done tasks could be archived)
//   POST                   : archive every Done task of the project
//   PATCH /:taskId/restore : bring one archived task back to the board
// Archiving only sets the "archived" flag and the "archivedAt" date that the Kanban task has (added by Fontaine, who also
// built the Archive button for single tasks on the board). The board hides archived tasks by itself, nothing is deleted,
// and a task is always one click from coming back. This router adds what the board does not have:
// archiving all Done tasks at once, and a page that lists the archived tasks.
// The models are passed in (dependency injection, like the Prompt Library router), so the routes
// can be tested without a real database.

const express = require('express');
const mongoose = require('mongoose');
const { buildArchivedEntries } = require('../utils/taskArchive');
const { httpError, findProjectForMember } = require('../utils/projectAccess');

function createTaskArchiveRouter({ ProjectModel, TaskModel } = {}) {
  // mergeParams lets this router see :projectId from the path it is mounted on in index.js.
  const router = express.Router({ mergeParams: true });

  // The models are looked up when a request comes in, unless they were passed in (tests do that).
  const models = () => ({
    Project: ProjectModel || require('../models/Project'),
    Task: TaskModel || require('../kanban/models').Task,
  });

  router.get('/', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    const projectId = String(project._id); // the board saves the project id as text on each task

    const archived = await Task.find({ projectId, archived: true }).lean();
    const eligibleToArchive = await Task.countDocuments({ projectId, status: 'done', archived: { $ne: true } });
    res.json({ ok: true, data: { projectName: project.name, tasks: buildArchivedEntries(archived), eligibleToArchive } });
  });

  router.post('/', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);

    const result = await Task.updateMany(
      { projectId: String(project._id), status: 'done', archived: { $ne: true } },
      { $set: { archived: true, archivedAt: new Date() } }
    );
    res.json({ ok: true, data: { archivedCount: result.modifiedCount } });
  });

  router.patch('/:taskId/restore', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    if (!mongoose.isValidObjectId(req.params.taskId)) throw httpError(400, 'That task id is not valid.');

    // The task keeps its old status, so it goes back to the column it was archived from (Done).
    const task = await Task.findOneAndUpdate(
      { _id: req.params.taskId, projectId: String(project._id), archived: true },
      { $set: { archived: false, archivedAt: null } },
      { returnDocument: 'after' }
    ).lean();
    if (!task) throw httpError(404, 'Archived task not found in this project.');
    res.json({ ok: true, data: { taskId: String(task._id) } });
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

module.exports = createTaskArchiveRouter;