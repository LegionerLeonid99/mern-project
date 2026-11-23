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
  router.param('milestoneId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid milestone ID.' });
    next();
  });

  router.get('/tasks', async (req, res) => {
    // $ne keeps older tasks visible when they have no archived field.
    const query = { projectId: req.params.projectId, archived: { $ne: true } };
    res.json(await Task.find(query).sort({ createdAt: 1 }).lean());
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
    const updateQuery = { ...query };
    if ('archived' in fields) {
      const wasArchived = previous.archived === true;
      // Match the state we read so concurrent requests cannot reset the archive timestamp.
      updateQuery.archived = wasArchived ? true : { $ne: true };
      if (fields.archived !== wasArchived)
        fields.archivedAt = fields.archived ? new Date() : null;
    }
    const task = await Task.findOneAndUpdate(
      updateQuery,
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!task) {
      if ('archived' in fields && await Task.findOne(query).lean())
        return res.status(409).json({ error: 'Task archive status changed. Reload and try again.' });
      return res.status(404).json({ error: 'Task no longer exists.' });
    }
    res.json(task);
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
