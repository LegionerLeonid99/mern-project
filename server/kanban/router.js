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
  TaskComment,
  Deliverable,
  Milestone,
  Project = require('../models/Project'),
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
  router.param('commentId', (req, res, next, id) => {
    if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ error: 'Invalid comment ID.' });
    next();
  });

  router.get('/tasks', async (req, res) => {
    // $ne keeps older tasks visible when they have no archived field.
    const query = { projectId: req.params.projectId, archived: { $ne: true } };
    await Task.ensureTaskNumbers(query.projectId);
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
    logTaskActivity(req, 'created', task);
  });
  async function updateTask(res, query, fields, formatTask = (task) => task) {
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
    res.json(formatTask(task));
  }
  router.patch('/tasks/:taskId', async (req, res) => {
    const query = { _id: req.params.taskId, projectId: req.params.projectId };
    return updateTask(res, query, taskFields(req.body, true));
  });

  function membershipQuery(user) {
    return { $or: [{ 'members.userId': String(user._id) }, { 'members.email': user.email }] };
  }
  async function loadCommentScope(req, res, next) {
    const { projectId, taskId } = req.params;
    if (!mongoose.isObjectIdOrHexString(projectId))
      return res.status(404).json({ error: 'Project not found.' });
    const project = await Project.findOne({ _id: projectId, ...membershipQuery(req.user) }).lean();
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    const task = await Task.findOne({ _id: taskId, projectId }).lean();
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    req.commentScope = { projectId, taskId };
    req.commentMembers = project.members;
    next();
  }
  function commentResponse(comment, user) {
    const { _id, authorId, authorName, text, mentions, createdAt, editedAt } = comment;
    return { id: String(_id), authorName, text, mentions, createdAt, editedAt, mine: authorId === String(user._id) };
  }
  function ownCommentQuery(req) {
    return { ...req.commentScope, _id: req.params.commentId, authorId: String(req.user._id) };
  }
  router.route('/tasks/:taskId/comments')
    .all(requireAuth, loadCommentScope)
    .get(async (req, res) => {
      const comments = await TaskComment.find(req.commentScope).sort({ createdAt: 1, _id: 1 }).lean();
      res.json({
        comments: comments.map((comment) => commentResponse(comment, req.user)),
        members: req.commentMembers.map(({ email, name }) => ({ id: email, name })),
      });
    })
    .post(async (req, res) => {
      const fields = commentFields(req.body, req.commentMembers);
      const comment = await TaskComment.create({
        ...req.commentScope,
        ...fields,
        authorId: String(req.user._id),
        authorName: req.user.name,
      });
      res.status(201).json(commentResponse(comment, req.user));
    });
  router.route('/tasks/:taskId/comments/:commentId')
    .all(requireAuth, loadCommentScope)
    .patch(async (req, res) => {
      const query = ownCommentQuery(req);
      const previous = await TaskComment.findOne(query).lean();
      if (!previous) return res.status(404).json({ error: 'Editable comment not found.' });
      const fields = commentFields(req.body, req.commentMembers, previous.mentions);
      const comment = await TaskComment.findOneAndUpdate(
        query,
        { $set: { ...fields, editedAt: new Date() } },
        { new: true, runValidators: true },
      );
      if (!comment) return res.status(404).json({ error: 'Editable comment not found.' });
      res.json(commentResponse(comment, req.user));
    })
    .delete(async (req, res) => {
      const comment = await TaskComment.findOneAndDelete(ownCommentQuery(req));
      if (!comment) return res.status(404).json({ error: 'Editable comment not found.' });
      res.status(204).end();
    });
  function assignmentKeys(project, user) {
    const userId = String(user._id);
    const member = project.members.find((item) => item.userId === userId || item.email === user.email);
    if (!member) return [];
    const keys = [userId, user.email, member.email];
    // Older Tasks Items records use the member's display name as the assignee.
    if (member.name && project.members.filter(({ name }) => name === member.name).length === 1)
      keys.push(member.name);
    return [...new Set(keys.filter(Boolean))];
  }
  router.get('/assigned-tasks', requireAuth, async (req, res) => {
    if (req.params.projectId !== 'personal-calendar')
      return res.status(404).json({ error: 'Calendar not found.' });
    const projects = await Project.find(membershipQuery(req.user)).sort({ name: 1 }).lean();
    const scopes = projects.map((project) => ({
      projectId: String(project._id),
      assigneeUserId: { $in: assignmentKeys(project, req.user) },
    }));
    await Promise.all(scopes.map(({ projectId }) => Task.ensureTaskNumbers(projectId)));
    const tasks = scopes.length ? await Task.find({ archived: { $ne: true }, $or: scopes })
      .sort({ createdAt: 1 }).lean() : [];
    res.json({
      tasks,
      viewerName: req.user.name,
      projects: projects.map(({ _id, name, members }) => ({
        id: String(_id),
        name,
        members: members.map(({ email, name: memberName }) => ({ id: email, name: memberName })),
      })),
    });
  });
  router.patch('/assigned-tasks/:taskId', requireAuth, async (req, res) => {
    const { projectId, taskId } = req.params;
    if (!mongoose.isObjectIdOrHexString(projectId))
      return res.status(404).json({ error: 'Project not found.' });
    const project = await Project.findOne({ _id: projectId, ...membershipQuery(req.user) }).lean();
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    const keys = assignmentKeys(project, req.user);
    const fields = taskFields(req.body, true);
    if ('archived' in fields)
      return res.status(400).json({ error: 'Use the project board to archive tasks.' });
    const query = { _id: taskId, projectId, archived: { $ne: true }, assigneeUserId: { $in: keys } };
    return updateTask(res, query, fields, (task) => ({
      ...(task.toObject?.() ?? task),
      assignedToViewer: keys.includes(task.assigneeUserId),
    }));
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
  async function milestoneTasks(projectId, ids) {
    if (!ids.length) return new Map();
    const tasks = await Task.find({ projectId, _id: { $in: ids } }).sort({ createdAt: 1 }).lean();
    return new Map(tasks.map(({ _id, title, status, archived }) => [
      String(_id), { _id, title, status, archived: archived === true },
    ]));
  }
  async function validateMilestoneLinks(projectId, fields) {
    if (!fields.taskIds) return null;
    const tasks = await milestoneTasks(projectId, fields.taskIds);
    if (tasks.size !== fields.taskIds.length) {
      const error = new Error('One or more selected tasks no longer exist in this project.');
      error.status = 400;
      throw error;
    }
    return tasks;
  }
  function withLinkedTasks(milestone, tasks) {
    // Resolve links from current project tasks, including when another endpoint deletes a task.
    const linkedTasks = (milestone.taskIds ?? []).map((id) => tasks.get(String(id))).filter(Boolean);
    return { ...milestone, taskIds: linkedTasks.map(({ _id }) => _id), linkedTasks };
  }
  router.get('/milestones', async (req, res) => {
    const { projectId } = req.params;
    const milestones = await Milestone.find({ projectId }).sort({ createdAt: 1 }).lean();
    const ids = [...new Set(milestones.flatMap(({ taskIds = [] }) => taskIds.map(String)))];
    const tasks = await milestoneTasks(projectId, ids);
    res.json(milestones.map((milestone) => withLinkedTasks(milestone, tasks)));
  });
  router.post('/milestones', async (req, res) => {
    const fields = milestoneFields(req.body);
    const tasks = await validateMilestoneLinks(req.params.projectId, fields);
    const milestone = await Milestone.create({
      ...fields,
      projectId: req.params.projectId,
      status: 'incomplete',
    });
    const record = milestone.toObject?.() ?? milestone;
    res.status(201).json(withLinkedTasks(record, tasks ?? new Map()));
  });
  router.put('/milestones/:milestoneId', async (req, res) => {
    const fields = milestoneFields(req.body, true);
    const query = { _id: req.params.milestoneId, projectId: req.params.projectId };
    const tasks = await validateMilestoneLinks(query.projectId, fields);
    const milestone = await Milestone.findOneAndUpdate(
      query,
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!milestone) return res.status(404).json({ error: 'Milestone not found in this project.' });
    const record = milestone.toObject?.() ?? milestone;
    res.json(withLinkedTasks(record, tasks ?? await milestoneTasks(query.projectId, record.taskIds ?? [])));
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