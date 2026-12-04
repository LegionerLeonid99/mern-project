// Mounts Kanban endpoints, validates route parameters, and formats request failures.
const express = require('express');
const mongoose = require('mongoose');
const { createTaskActivityLogger, registerProjectMembership } = require('./routeHelpers');
const registerPersonalCalendar = require('./routes/personalCalendar');
const registerComments = require('./routes/comments');
const registerPromptRecords = require('./routes/promptRecords');
const registerTasks = require('./routes/tasks');
const registerDeliverables = require('./routes/deliverables');
const registerMilestones = require('./routes/milestones');

// Injected models let HTTP tests exercise the routes without a database connection.
function createKanbanRouter({
  Task,
  TaskComment,
  TaskPromptRecord,
  Deliverable,
  Milestone,
  Project = require('../models/Project'),
  isReady = () => mongoose.connection.readyState === 1,
}) {
  const router = express.Router({ mergeParams: true });

  router.use((req, res, next) => {
    if (!req.params.projectId?.trim() || req.params.projectId.length > 200) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }
    if (!isReady()) {
      return res.status(503).json({
        error: 'Database is unavailable. Please try again later.',
      });
    }
    next();
  });

  router.param('taskId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }
    next();
  });

  router.param('milestoneId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return res.status(400).json({ error: 'Invalid milestone ID.' });
    }
    next();
  });

  router.param('commentId', (req, res, next, id) => {
    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).json({ error: 'Invalid comment ID.' });
    }
    next();
  });

  router.param('promptRecordId', (req, res, next, id) => {
    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).json({ error: 'Invalid prompt record ID.' });
    }
    next();
  });

  const logTaskActivity = createTaskActivityLogger(Project);
  // The calendar spans projects, and comment lookups hide inaccessible records with a 404.
  registerPersonalCalendar(router, { Project, Task });
  registerComments(router, { Project, Task, TaskComment });
  registerProjectMembership(router, Project);
  registerPromptRecords(router, { Task, TaskPromptRecord });
  registerTasks(router, { Task, TaskComment, TaskPromptRecord, logTaskActivity });
  registerDeliverables(router, { Deliverable });
  registerMilestones(router, { Task, Milestone });

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status =
      error.status || (error.name === 'ValidationError' ? 400 : error.code === 11000 ? 409 : 500);

    res.status(status).json({
      error:
        status === 500
          ? 'Could not save or load Kanban data. Please try again.'
          : status === 409
            ? 'Data changed while saving. Reload and try again.'
            : error.message,
    });
  });

  return router;
}

module.exports = createKanbanRouter;
