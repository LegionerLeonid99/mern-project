// server/routes/taskArchiveRoutes.js
// The Task Archive of one project, mounted at /api/projects/:projectId/archive.
//   GET                    : the archived tasks, and what the person asking may do with them
//   POST                   : archive every Done task of the project
//   PATCH /:taskId/restore : bring one archived task back to the board
//   DELETE /:taskId        : delete one archived task for good (and its prompt records and comments)
// Archiving only sets the "archived" flag and the "archivedAt" date that the Kanban task has (added by Fontaine, who also
// built the Archive button for single tasks on the board). The board hides archived tasks by itself.
// The permissions are the same ones the board uses (projectPermissions.js), so an observer can only look.
// The models are passed in (dependency injection, like the Prompt Library router), so the routes
// can be tested without a real database.

const express = require('express');
const mongoose = require('mongoose');
const { hasPermission } = require('../middleware/projectPermissions');
const { buildArchivedEntries } = require('../utils/taskArchive');
const { httpError, findProjectForMember, currentMember, roleOf, canOnTask } = require('../utils/projectAccess');

function createTaskArchiveRouter({ ProjectModel, TaskModel, PromptRecordModel, CommentModel } = {}) {
  // mergeParams lets this router see :projectId from the path it is mounted on in index.js.
  const router = express.Router({ mergeParams: true });

  // The models are looked up when a request comes in, unless they were passed in (tests do that).
  const models = () => ({
    Project: ProjectModel || require('../models/Project'),
    Task: TaskModel || require('../kanban/models').Task,
    PromptRecord: PromptRecordModel || require('../kanban/models').TaskPromptRecord,
    Comment: CommentModel || require('../kanban/models').TaskComment,
  });

  const checkTaskId = (id) => {
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'That task id is not valid.');
  };

  // Finds one archived task of this project, or gives 404.
  const findArchivedTask = async (Task, project, taskId) => {
    checkTaskId(taskId);
    const task = await Task.findOne({ _id: taskId, projectId: String(project._id), archived: true }).lean();
    if (!task) throw httpError(404, 'Archived task not found in this project.');
    return task;
  };

  router.get('/', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    const member = currentMember(project, req);
    const projectId = String(project._id); // the board saves the project id as text on each task

    const archived = await Task.find({ projectId, archived: true }).lean();
    const eligibleToArchive = await Task.countDocuments({ projectId, status: 'done', archived: { $ne: true } });

    // Each task says if this person may restore or delete it, so the page only shows buttons that work.
    const tasks = buildArchivedEntries(archived).map((entry) => ({
      ...entry,
      canRestore: canOnTask(member, entry, req, 'edit_all_tasks', 'edit_own_tasks'),
      canDelete: canOnTask(member, entry, req, 'delete_tasks', 'delete_own_tasks'),
    }));

    res.json({
      ok: true,
      data: {
        projectName: project.name,
        tasks,
        eligibleToArchive,
        canArchive: hasPermission(roleOf(member), 'edit_all_tasks'),
      },
    });
  });

  router.post('/', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    if (!hasPermission(roleOf(currentMember(project, req)), 'edit_all_tasks')) {
      throw httpError(403, 'You do not have permission to archive tasks.');
    }

    const result = await Task.updateMany(
      { projectId: String(project._id), status: 'done', archived: { $ne: true } },
      { $set: { archived: true, archivedAt: new Date() } }
    );
    res.json({ ok: true, data: { archivedCount: result.modifiedCount } });
  });

  router.patch('/:taskId/restore', async (req, res) => {
    const { Project, Task } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    const task = await findArchivedTask(Task, project, req.params.taskId);
    if (!canOnTask(currentMember(project, req), task, req, 'edit_all_tasks', 'edit_own_tasks')) {
      throw httpError(403, 'You do not have permission to restore this task.');
    }

    // The task keeps its old status, so it goes back to the column it was archived from (Done).
    await Task.findOneAndUpdate(
      { _id: task._id, projectId: String(project._id), archived: true },
      { $set: { archived: false, archivedAt: null } }
    ).lean();
    res.json({ ok: true, data: { taskId: String(task._id) } });
  });

  // Deleting cannot be undone. Only archived tasks can be deleted here, so a task on the board is never hit by mistake.
  router.delete('/:taskId', async (req, res) => {
    const { Project, Task, PromptRecord, Comment } = models();
    const project = await findProjectForMember(Project, req.params.projectId, req);
    const task = await findArchivedTask(Task, project, req.params.taskId);
    if (!canOnTask(currentMember(project, req), task, req, 'delete_tasks', 'delete_own_tasks')) {
      throw httpError(403, 'You do not have permission to delete this task.');
    }

    const projectId = String(project._id);
    await Task.deleteOne({ _id: task._id, projectId, archived: true });
    // The prompt records and comments belong to the task, so they go with it (the board does the same for prompt records).
    await PromptRecord.deleteMany({ projectId, taskId: task._id });
    await Comment.deleteMany({ projectId, taskId: task._id });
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