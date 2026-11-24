const express = require('express');
const mongoose = require('mongoose');
const { DELIVERABLES, STAGE_LABELS, taskFields, deliverableLinks } = require('./validation');
const Project = require('../models/Project');
const { logActivity } = require('../utils/activityLog');

const DEMO_ACTOR = { email: 'demo@example.com', name: 'Demo User' };

function actorFromReq(req) {
  return req.user ? { email: req.user.email, name: req.user.name } : DEMO_ACTOR;
}

// Projects are referenced by id (String) everywhere in this router, so the
// name has to be looked up for display — but a project name doesn't
// change the rest of the request, and a lookup failure shouldn't ever
// break a task save, so this (and logTaskActivity below) always run
// fire-and-forget, after the response has already been sent.
async function resolveProjectName(projectId) {
  if (!mongoose.isValidObjectId(projectId)) return projectId;
  try {
    const project = await Project.findById(projectId).select('name').lean();
    return project?.name || projectId;
  } catch {
    return projectId;
  }
}

async function logTaskActivity(req, verb, task, { detail = '' } = {}) {
  // Guards against the REAL mongoose connection state, not this router's
  // injectable isReady() (router.test.js stubs that to true with no real
  // database behind it — without this check, Project.findById below would
  // buffer forever against a connection that doesn't exist).
  if (mongoose.connection.readyState !== 1) return;
  try {
    const actor = actorFromReq(req);
    const projectName = await resolveProjectName(req.params.projectId);
    await logActivity({
      projectId: req.params.projectId,
      projectName,
      verb,
      targetType: 'task',
      targetId: String(task._id || task.id),
      targetTitle: task.title,
      detail,
      actorEmail: actor.email,
      actorName: actor.name,
    });
  } catch (err) {
    console.error('Failed to log task activity:', err.message);
  }
}

// Dependency injection lets the HTTP contract be tested without writing to the team's database.
function createKanbanRouter({
  Task,
  Deliverable,
  isReady = () => mongoose.connection.readyState === 1,
}) {
  const router = express.Router({ mergeParams: true });
  router.use((req, res, next) => {
    if (!req.params.projectId?.trim() || req.params.projectId.length > 200)
      return res.status(400).json({ error: 'Invalid project ID.' });
    if (!isReady())
      return res.status(503).json({ error: 'Database is unavailable. Please try again later.' });
    next();
  });
  router.param('taskId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid task ID.' });
    next();
  });

  router.get('/tasks', async (req, res) => {
    res.json(await Task.find({ projectId: req.params.projectId }).sort({ createdAt: 1 }).lean());
  });
  router.post('/tasks', async (req, res) => {
    const fields = taskFields(req.body);
    const now = new Date();
    const task = await Task.create({
      ...fields,
      projectId: req.params.projectId,
      createdDate: now.toISOString().slice(0, 10),
      contextUpdatedAt: fields.context || fields.contextTool ? now : null,
    });
    res.status(201).json(task);
    logTaskActivity(req, 'created', task);
  });
  router.patch('/tasks/:taskId', async (req, res) => {
    const fields = taskFields(req.body, true);
    const query = { _id: req.params.taskId, projectId: req.params.projectId };
    const previous = await Task.findOne(query).lean();
    if (!previous) return res.status(404).json({ error: 'Task not found in this project.' });
    if (
      ('context' in fields && fields.context !== previous.context) ||
      ('contextTool' in fields && fields.contextTool !== previous.contextTool)
    )
      fields.contextUpdatedAt = new Date();
    const task = await Task.findOneAndUpdate(
      query,
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!task) return res.status(404).json({ error: 'Task no longer exists.' });
    res.json(task);
    if ('status' in fields && fields.status !== previous.status) {
      if (fields.status === 'done') logTaskActivity(req, 'marked_done', task);
      else logTaskActivity(req, 'moved', task, { detail: STAGE_LABELS[fields.status] || fields.status });
    }
    if ('description' in fields && fields.description !== previous.description) {
      logTaskActivity(req, 'updated_description', task);
    }
  });
  router.delete('/tasks/:taskId', async (req, res) => {
    const task = await Task.findOneAndDelete({
      _id: req.params.taskId,
      projectId: req.params.projectId,
    });
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    res.status(204).end();
  });

  router.get('/deliverables', async (req, res) => {
    const saved = await Deliverable.find({ projectId: req.params.projectId }).lean();
    res.json(
      DELIVERABLES.map(
        (type) =>
          saved.find((item) => item.type === type) || {
            projectId: req.params.projectId,
            type,
            links: [],
          },
      ),
    );
  });
  router.put('/deliverables/:type', async (req, res) => {
    if (!DELIVERABLES.includes(req.params.type))
      return res.status(400).json({ error: 'Invalid deliverable type.' });
    const links = deliverableLinks(req.body);
    const query = { projectId: req.params.projectId, type: req.params.type };
    const group = await Deliverable.findOneAndUpdate(
      query,
      { $set: { links } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    res.json(group);
  });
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