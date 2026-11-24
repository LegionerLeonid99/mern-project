/**
 * server/kanban/router.js
 * Express router factory for Kanban API under `/api/projects/:projectId`.
 * Mounted by index.js as `app.use('/api/projects/:projectId', createKanbanRouter(...))`.
 * Exposes routes (all scoped to :projectId):
 *   GET    /tasks           — list all tasks for project (sorted by createdAt asc)
 *   POST   /tasks           — create task (validates via taskFields, sets createdDate + contextUpdatedAt)
 *   PATCH  /tasks/:taskId   — update task (validates via taskFields partial, updates contextUpdatedAt on context/tool change)
 *   DELETE /tasks/:taskId   — delete task
 *   GET    /deliverables    — list all 4 deliverable types (fills missing with empty links[])
 *   PUT    /deliverables/:type — upsert deliverable links for a type (validates via deliverableLinks)
 * Validation: shared constants from validation.js (STAGES, DELIVERABLES, TOOLS, taskFields, deliverableLinks).
 * Error handling: centralized middleware maps ValidationError→400, duplicate key→409, else→500.
 * Dependency injection: accepts { Task, Deliverable, isReady } for testing with in-memory doubles.
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-16 (origin branch S1-Backup-Kanban-Fontaine, commit "feat: add prototype Kanban as a starting point for further development")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 2 commits
 */
const express = require('express');
const mongoose = require('mongoose');
const { DELIVERABLES, taskFields, deliverableLinks, milestoneFields } = require('./validation');

// Dependency injection lets the HTTP contract be tested without writing to the team's database.
function createKanbanRouter({
  Task,
  Deliverable,
  Milestone,
  isReady = () => mongoose.connection.readyState === 1,
}) {
  const router = express.Router({ mergeParams: true });
  // Global middleware: validates projectId format and DB readiness for all routes.
  router.use((req, res, next) => {
    if (!req.params.projectId?.trim() || req.params.projectId.length > 200)
      return res.status(400).json({ error: 'Invalid project ID.' });
    if (!isReady())
      return res.status(503).json({ error: 'Database is unavailable. Please try again later.' });
    next();
  });
  // Param validator for :taskId — must be 24-char hex (Mongo ObjectId).
  router.param('taskId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid task ID.' });
    next();
  });
  router.param('milestoneId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid milestone ID.' });
    next();
  });

  // GET /tasks — returns all tasks for the project, sorted by creation order (oldest first).
  router.get('/tasks', async (req, res) => {
    // $ne keeps older tasks visible when they have no archived field.
    const query = { projectId: req.params.projectId, archived: { $ne: true } };
    res.json(await Task.find(query).sort({ createdAt: 1 }).lean());
  });
  // POST /tasks — creates a new task. Validates body via taskFields, injects projectId,
  // sets createdDate to today (YYYY-MM-DD), and contextUpdatedAt if context/tool provided.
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
  });
  // PATCH /tasks/:taskId — updates a task. Validates partial body via taskFields(true),
  // ensures task belongs to project, updates contextUpdatedAt if context or contextTool changed.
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
  });
  // DELETE /tasks/:taskId — deletes a task belonging to the project. Returns 204 on success.
  router.delete('/tasks/:taskId', async (req, res) => {
    const task = await Task.findOneAndDelete({
      _id: req.params.taskId,
      projectId: req.params.projectId,
    });
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    res.status(204).end();
  });

  // GET /deliverables — returns all 4 DELIVERABLES types, filling missing with empty links[].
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
  // PUT /deliverables/:type — upserts a deliverable group. Validates type ∈ DELIVERABLES,
  // validates links via deliverableLinks, uses upsert to create or replace.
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
  router.get('/milestones', async (req, res) => {
    res.json(await Milestone.find({ projectId: req.params.projectId }).sort({ createdAt: 1 }).lean());
  });
  router.post('/milestones', async (req, res) => {
    const fields = milestoneFields(req.body);
    const milestone = await Milestone.create({
      ...fields,
      projectId: req.params.projectId,
      status: 'incomplete',
    });
    res.status(201).json(milestone);
  });
  router.put('/milestones/:milestoneId', async (req, res) => {
    const fields = milestoneFields(req.body);
    const query = { _id: req.params.milestoneId, projectId: req.params.projectId };
    const milestone = await Milestone.findOneAndUpdate(
      query,
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!milestone) return res.status(404).json({ error: 'Milestone not found in this project.' });
    res.json(milestone);
  });
  router.delete('/milestones/:milestoneId', async (req, res) => {
    const milestone = await Milestone.findOneAndDelete({
      _id: req.params.milestoneId,
      projectId: req.params.projectId,
    });
    if (!milestone) return res.status(404).json({ error: 'Milestone not found in this project.' });
    res.status(204).end();
  });
  // Centralized error handler: maps Mongoose errors to HTTP status + user-facing message.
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
