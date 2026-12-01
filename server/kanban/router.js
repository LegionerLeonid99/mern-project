const express = require('express');
const mongoose = require('mongoose');
const {
  DELIVERABLES,
  STAGE_LABELS,
  taskFields,
  deliverableLinks,
  milestoneFields,
  commentFields,
  promptRecordFields,
} = require('./validation');
const { logActivity } = require('../utils/activityLog');
const { libraryRecordsOnly } = require('./promptRecordFilters');
const { canReassignTask } = require('./taskAssignment');
const { issueInitialBriefingGrant, allowsInitialBriefing } = require('./initialBriefingGrant');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { requireAuth } = require('../middleware/auth');
const {
  hasPermission,
  getPermissions,
  requirePermission,
} = require('../middleware/projectPermissions');

const DEMO_ACTOR = { email: 'demo@example.com', name: 'Demo User' };
const REASSIGN_DENIED =
  'Only the current assignee or a project manager or owner can reassign this task.';

function actorFromReq(req) {
  return req.user ? { email: req.user.email, name: req.user.name } : DEMO_ACTOR;
}

// Check permissions using the authenticated project member attached to req.
function canPerform(req, permission) {
  return hasPermission(req.currentMember?.role, permission);
}

// Return permission errors using the Kanban response format.
function forbidden(res, message) {
  return res.status(403).json({ error: message });
}

// Match a user's membership record by userId first, falling back to normalised email
// so seeded or pre-migration memberships without userId continue to work safely.
function findProjectMember(project, user) {
  if (!project || !Array.isArray(project.members) || !user) return null;
  const userId = user._id ? String(user._id) : null;
  const email = user.email ? user.email.trim().toLowerCase() : null;
  return (
    project.members.find(
      (member) =>
        (userId && member.userId && String(member.userId) === userId) ||
        (email && member.email && member.email.trim().toLowerCase() === email),
    ) || null
  );
}

// Collect email plus legacy userId identifiers belonging to the authenticated user.
function assignmentKeys(project, user) {
  const member = findProjectMember(project, user);
  if (!member) return [];
  const userId = user._id ? String(user._id) : null;
  const keys = [
    userId,
    member.userId && String(member.userId),
    user.email,
    user.email && user.email.trim().toLowerCase(),
    member.email,
    member.email && member.email.trim().toLowerCase(),
  ];
  return [...new Set(keys.filter(Boolean))];
}

// Resolve a project member userId/email to the canonical lowercase email stored on tasks.
// Undefined means the value is not a project member. null remains unassigned.
function canonicalAssignee(project, assigneeUserId) {
  if (assigneeUserId === null) return null;
  const target = String(assigneeUserId).trim();
  const targetLower = target.toLowerCase();
  const member = project.members.find(
    (member) =>
      (member.userId && String(member.userId) === target) ||
      (member.email && member.email.trim().toLowerCase() === targetLower),
  );
  return member?.email ? member.email.trim().toLowerCase() : undefined;
}

// Dependency injection lets the HTTP contract be tested without writing to the team's database.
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

  // Resolve project name for fire-and-forget activity logging after responses are sent.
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
    // Guard against the real mongoose connection state so unit tests without a DB never buffer.
    if (mongoose.connection.readyState !== 1) return;
    try {
      const actor = actorFromReq(req);
      const projectName = req.project?.name || (await resolveProjectName(req.params.projectId));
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

  function membershipQuery(user) {
    return {
      $or: [{ 'members.userId': String(user._id) }, { 'members.email': user.email },
      ],
    };
  }

  // Personal Calendar endpoints live at /api/projects/personal-calendar/assigned-tasks
  // and /api/projects/:projectId/assigned-tasks/:taskId, so they run before the
  // single-project ObjectId membership middleware below.
  router.get('/assigned-tasks', requireAuth, async (req, res) => {
    if (req.params.projectId !== 'personal-calendar') {
      return res.status(404).json({ error: 'Calendar not found.' });
    }
    const projects = (
      await Project.find(membershipQuery(req.user)).sort({ name: 1 }).lean()
    ).filter((project) => {
      const member = findProjectMember(project, req.user);
      if (!member) return false;
      return member.role ? hasPermission(member.role, 'view_tasks') : true;
    },
    );
    const scopes = projects.map((project) => ({
      projectId: String(project._id),
      assigneeUserId: { $in: assignmentKeys(project, req.user) },
    }));
    await Promise.all(scopes.map(({ projectId }) => Task.ensureTaskNumbers(projectId)));
    const tasks = scopes.length
      ? await Task.find({ archived: { $ne: true }, $or: scopes })
          .sort({ createdAt: 1 })
          .lean()
      : [];
    res.json({
      tasks,
      viewerName: req.user.name,
      projects: projects.map((project) => {
        const currentMember = findProjectMember(project, req.user);
        const role = currentMember?.role || 'member';
        return {
          id: String(project._id),
          name: project.name,
          permissions: getPermissions(role),
          members: project.members.map(({ userId, email, name: memberName }) => ({
            id: email.trim().toLowerCase(),
            userId: userId ? String(userId) : '',
            email: email.trim().toLowerCase(),
            name: memberName,
          })),
        };
      }),
    });
  });

  router.patch('/assigned-tasks/:taskId', requireAuth, async (req, res) => {
    const { projectId, taskId } = req.params;
    if (!mongoose.isObjectIdOrHexString(projectId)) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    const project = await Project.findOne({ _id: projectId, ...membershipQuery(req.user) }).lean();
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const currentMember = findProjectMember(project, req.user);
    const role = currentMember?.role || 'member';
    const canEdit = hasPermission(role, 'edit_all_tasks') || hasPermission(role, 'edit_own_tasks');
    const canAssign = hasPermission(role, 'assign_tasks');
    if (!canEdit && !canAssign) {
      return forbidden(res, 'You do not have permission to edit or assign tasks.');
    }

    const keys = assignmentKeys(project, req.user);
    const fields = taskFields(req.body, true);
    if ('archived' in fields) {
      return res.status(400).json({ error: 'Use the project board to archive tasks.' });
    }
    const query = {
      _id: taskId,
      projectId,
      archived: { $ne: true },
      assigneeUserId: { $in: keys },
    };
    const previous = await Task.findOne(query).lean();
    if (!previous) return res.status(404).json({ error: 'Task not found in this project.' });

    if ('assigneeUserId' in fields) {
      if (!canReassignTask(role, previous.assigneeUserId, keys)) {
        return forbidden(res, REASSIGN_DENIED);
      }
      const assigneeEmail = canonicalAssignee(project, fields.assigneeUserId);
      if (assigneeEmail === undefined) {
        return res
          .status(400)
          .json({ error: 'The assignee must be a registered member of this project.' });
      }
      fields.assigneeUserId = assigneeEmail;
    }

    if (
      ('context' in fields && fields.context !== previous.context) ||
      ('contextTool' in fields && fields.contextTool !== previous.contextTool)
    ) {
      fields.contextUpdatedAt = new Date();
    }

    const task = await Task.findOneAndUpdate(
      query,
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!task) return res.status(404).json({ error: 'Task no longer exists.' });

    const record = task.toObject?.() ?? task;
    res.json({
      ...record,
      assignedToViewer: keys.includes(record.assigneeUserId),
    });

    if (fields.status && fields.status !== previous.status) {
      if (fields.status === 'done') logTaskActivity(req, 'marked_done', record);
      else {
        logTaskActivity(req, 'moved', record, {
          detail: STAGE_LABELS[fields.status] || fields.status,
        });
      }
    }
    if (fields.description !== undefined && fields.description !== previous.description) {
      logTaskActivity(req, 'updated_description', record);
    }
  });

  // Task comments — scoped to authenticated members of the project (returns 404 to outsiders).
  async function loadCommentScope(req, res, next) {
    const { projectId, taskId } = req.params;
    if (!mongoose.isObjectIdOrHexString(projectId)) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    const project = await Project.findOne({ _id: projectId, ...membershipQuery(req.user) }).lean();
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    const member = findProjectMember(project, req.user);
    if (member?.role && !hasPermission(member.role, 'view_tasks')) {
      return forbidden(res, 'You do not have permission to view task comments.');
    }
    const task = await Task.findOne({ _id: taskId, projectId }).lean();
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    req.commentScope = { projectId, taskId };
    req.commentMembers = project.members;
    next();
  }

  function commentResponse(comment, user) {
    const { _id, authorId, authorName, text, mentions, createdAt, editedAt } = comment;
    return {
      id: String(_id),
      authorName,
      text,
      mentions,
      createdAt,
      editedAt,
      mine: authorId === String(user._id),
    };
  }

  function ownCommentQuery(req) {
    return { ...req.commentScope, _id: req.params.commentId, authorId: String(req.user._id) };
  }

  router
    .route('/tasks/:taskId/comments')
    .all(requireAuth, loadCommentScope)
    .get(async (req, res) => {
      const comments = await TaskComment.find(req.commentScope)
        .sort({ createdAt: 1, _id: 1 })
        .lean();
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

  router
    .route('/tasks/:taskId/comments/:commentId')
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

  // SPRINT 3 - Protect every single-project Kanban endpoint below.
  // Uses the injected Project model so unit tests and production share one path.
  router.use(requireAuth);
  router.use(async (req, res, next) => {
    try {
      const { projectId } = req.params;
      if (!mongoose.isValidObjectId(projectId)) {
        return res.status(400).json({ error: 'Invalid project ID.' });
      }
      const project = await Project.findById(projectId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const currentMember = findProjectMember(project, req.user);
      if (!currentMember) {
        return res.status(403).json({ error: 'You are not a member of this project.' });
      }
      req.project = project;
      req.currentMember = currentMember;
      return next();
    } catch (error) {
      return next(error);
    }
  });

  async function loadPromptRecordTask(req, res, next) {
    const task = await Task.findOne({
      _id: req.params.taskId,
      projectId: req.params.projectId,
    }).lean();
    if (!task) return res.status(404).json({ error: 'Task not found in this project.' });
    req.promptRecordTask = task;
    req.promptRecordScope = {
      projectId: req.params.projectId,
      taskId: req.params.taskId,
    };
    next();
  }

  function canCreatePromptRecords(req) {
    return hasPermission(req.currentMember?.role, 'create_tasks');
  }

  function canEditCurrentBriefing(req, task = req.promptRecordTask) {
    const assignee = task.assigneeUserId;
    return canPerform(req, 'edit_all_tasks') ||
      (canPerform(req, 'edit_own_tasks') &&
        assignee != null &&
        assignmentKeys(req.project, req.user).includes(String(assignee)));
  }

  function isProjectOwner(req) {
    return req.currentMember?.role?.trim().toLowerCase() === 'owner';
  }

  function promptRecordResponse(record, req) {
    const {
      _id,
      authorId,
      authorName,
      briefing,
      contextSnapshot,
      tool,
      outcome,
      note,
      createdAt,
      updatedAt,
      editedAt,
    } = record;
    const mine = Boolean(authorId) && authorId === String(req.user._id);
    return {
      id: String(_id),
      authorName,
      briefing: briefing || contextSnapshot || '',
      tool,
      outcome,
      note: note || '',
      createdAt,
      updatedAt,
      editedAt,
      mine,
      canEdit: mine || isProjectOwner(req),
    };
  }

  function editablePromptRecordQuery(req) {
    return {
      ...req.promptRecordScope,
      ...libraryRecordsOnly,
      _id: req.params.promptRecordId,
      ...(isProjectOwner(req) ? {} : { authorId: String(req.user._id) }),
    };
  }

  async function promptRecordsNewestFirst(scope) {
    return TaskPromptRecord.find({ ...scope, ...libraryRecordsOnly })
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }

  function samePromptRecord(record, fields) {
    return Boolean(record) &&
      record.briefing === fields.briefing &&
      (record.tool || null) === (fields.tool || null) &&
      (record.outcome || null) === (fields.outcome || null) &&
      (record.note || '') === (fields.note || '');
  }

  async function syncTaskPromptMirror(scope) {
    const [latest] = await promptRecordsNewestFirst(scope);
    await Task.findOneAndUpdate(
      { _id: scope.taskId, projectId: scope.projectId },
      {
        $set: {
          context: latest?.briefing || '',
          contextTool: latest?.tool || null,
          contextUpdatedAt: latest ? (latest.updatedAt || latest.createdAt || new Date()) : null,
        } },
      { new: false, runValidators: true },
    );
    return latest;
  }

  router
    .route('/tasks/:taskId/prompt-records')
    .all(requirePermission('view_tasks'), loadPromptRecordTask)
    .get(async (req, res) => {
      const [records, currentBriefing] = await Promise.all([
        promptRecordsNewestFirst(req.promptRecordScope),
        TaskPromptRecord.findOne({ ...req.promptRecordScope, inLibrary: false }).lean(),
      ]);
      res.json({
        records: records.map((record) => promptRecordResponse(record, req)),
        currentBriefing: currentBriefing
          ? {
              briefing: currentBriefing.briefing,
              tool: currentBriefing.tool,
              outcome: currentBriefing.outcome,
              note: currentBriefing.note,
            }
          : null,
        canCreate: canCreatePromptRecords(req),
      });
    })
    .post(async (req, res) => {
      if (!canCreatePromptRecords(req)) {
        return forbidden(res, 'You do not have permission to save prompt records.');
      }
      const fields = promptRecordFields(req.body);
      const clearCurrent = canEditCurrentBriefing(req);
      const currentQuery = { ...req.promptRecordScope, inLibrary: false };
      const [[latest], current] = await Promise.all([
        promptRecordsNewestFirst(req.promptRecordScope),
        clearCurrent ? TaskPromptRecord.findOne(currentQuery).lean() : null,
      ]);
      const duplicate = samePromptRecord(latest, fields);
      const record = duplicate
        ? latest
        : await TaskPromptRecord.create({
            ...req.promptRecordScope,
            ...fields,
            authorId: String(req.user._id),
            authorName: req.user.name,
          });
      await syncTaskPromptMirror(req.promptRecordScope);
      if (current) {
        // A briefing updated while publishing belongs to the new editor's save.
        await TaskPromptRecord.findOneAndDelete({
          ...currentQuery,
          _id: current._id,
          updatedAt: current.updatedAt });
      }
      res.status(duplicate ? 200 : 201).json(promptRecordResponse(record, req));
    });

  router.put(
    '/tasks/:taskId/current-briefing',
    requirePermission('view_tasks'),
    loadPromptRecordTask,
    async (req, res) => {
      const canEdit = canEditCurrentBriefing(req);
      const initialGrant = req.body?.initialBriefingGrant;
      if (
        !canEdit &&
        (!initialGrant || !canCreatePromptRecords(req) || req.body.briefing === null)
      ) {
        return forbidden(res, 'You do not have permission to edit this task’s briefing.');
      }

      const query = { ...req.promptRecordScope, inLibrary: false };
      if (req.body?.briefing === null) {
        await TaskPromptRecord.findOneAndDelete(query);
      } else {
        const fields = promptRecordFields(req.body, false, false);
        if (
          !canEdit &&
          !allowsInitialBriefing(initialGrant, req.user._id, req.promptRecordScope, fields)
        ) {
          return forbidden(res, 'You do not have permission to edit this task’s briefing.');
        }
        const update = {
          ...fields,
          inLibrary: false,
          authorId: String(req.user._id),
          authorName: req.user.name,
        };
        // Writes must wait until the model's partial unique index is ready.
        await TaskPromptRecord.init?.();
        const record = await TaskPromptRecord.findOneAndUpdate(
          query,
          canEdit ? { $set: update } : { $setOnInsert: update },
          { upsert: true, new: true, runValidators: true });
        if (!canEdit && !samePromptRecord(record, fields)) {
          return res
            .status(409)
            .json({ error: 'The task already has a different current briefing.' });
        }
      }
      res.status(204).end();
    });

  router
    .route('/tasks/:taskId/prompt-records/:promptRecordId')
    .all(requirePermission('view_tasks'), loadPromptRecordTask)
    .patch(async (req, res) => {
      const fields = promptRecordFields(req.body, true);
      const record = await TaskPromptRecord.findOneAndUpdate(
        editablePromptRecordQuery(req),
        { $set: { ...fields, editedAt: new Date() } },
        { new: true, runValidators: true },
      );
      if (!record) return res.status(404).json({ error: 'Editable prompt record not found.' });
      await syncTaskPromptMirror(req.promptRecordScope);
      res.json(promptRecordResponse(record, req));
    })
    .delete(async (req, res) => {
      const record = await TaskPromptRecord.findOneAndDelete(editablePromptRecordQuery(req));
      if (!record) return res.status(404).json({ error: 'Editable prompt record not found.' });
      await syncTaskPromptMirror(req.promptRecordScope);
      res.status(204).end();
    });

  // SPRINT 3 - All authorised project roles can view non-archived tasks.
  router.get('/tasks', requirePermission('view_tasks'), async (req, res) => {
    // $ne keeps older tasks visible when they have no archived field.
    const query = { projectId: req.params.projectId, archived: { $ne: true } };
    await Task.ensureTaskNumbers(query.projectId);
    res.json(await Task.find(query).sort({ createdAt: 1 }).lean());
  });

  // SPRINT 3 - Observers cannot create tasks.
  router.post('/tasks', requirePermission('create_tasks'), async (req, res) => {
    const fields = taskFields(req.body);
    const initialBriefing =
      req.body.initialBriefing == null
        ? null
        : promptRecordFields(req.body.initialBriefing, false, false);

    if (fields.assigneeUserId && !canPerform(req, 'assign_tasks')) {
      return forbidden(res, 'You do not have permission to assign tasks.');
    }

    const assigneeEmail = canonicalAssignee(req.project, fields.assigneeUserId);
    if (assigneeEmail === undefined) {
      return res.status(400).json({
        error: 'The assignee must be a registered member of this project.',
      });
    }
    fields.assigneeUserId = assigneeEmail;

    const now = new Date();
    const task = await Task.create({
      ...fields,
      projectId: req.params.projectId,
      createdDate: now.toISOString().slice(0, 10),
      contextUpdatedAt: fields.context || fields.contextTool ? now : null,
      ...(fields.archived === true ? { archivedAt: now } : {}),
    });

    if (initialBriefing && !canEditCurrentBriefing(req, task)) {
      const scope = { projectId: req.params.projectId, taskId: String(task._id) };
      const response = typeof task.toJSON === 'function' ? task.toJSON() : task;
      res
        .status(201)
        .json({
          ...response,
          initialBriefingGrant: issueInitialBriefingGrant(req.user._id, scope, initialBriefing) });
    } else {
      res.status(201).json(task);
    }
    logTaskActivity(req, 'created', task);
  });

  // SPRINT 3 - Enforce task editing permissions alongside archive and priority fields.
  router.patch('/tasks/:taskId', async (req, res) => {
    const canEditAll = canPerform(req, 'edit_all_tasks');
    const canEditOwn = canPerform(req, 'edit_own_tasks');
    const canAssign = canPerform(req, 'assign_tasks');

    if (!canEditAll && !canEditOwn && !canAssign) {
      return forbidden(res, 'You do not have permission to edit or assign tasks.');
    }

    const fields = taskFields(req.body, true);
    const baseQuery = {
      _id: req.params.taskId,
      projectId: req.params.projectId,
    };

    const previous = await Task.findOne(baseQuery).lean();
    if (!previous) {
      return res.status(404).json({ error: 'Task not found in this project.' });
    }

    if (fields.archived === true && previous.archived !== true && previous.status !== 'done') {
      return res.status(400).json({ error: 'Only completed tasks can be archived.' });
    }

    const viewerKeys = assignmentKeys(req.project, req.user);
    if (Object.hasOwn(fields, 'assigneeUserId')) {
      if (!canReassignTask(req.currentMember?.role, previous.assigneeUserId, viewerKeys)) {
        return forbidden(res, REASSIGN_DENIED);
      }
      const assigneeEmail = canonicalAssignee(req.project, fields.assigneeUserId);
      if (assigneeEmail === undefined) {
        return res.status(400).json({
          error: 'The assignee must be a registered member of this project.',
        });
      }
      fields.assigneeUserId = assigneeEmail;
    }

    const previousAssignee =
      previous.assigneeUserId == null ? null : String(previous.assigneeUserId);
    const isAssignedToCurrentUser =
      previousAssignee !== null && viewerKeys.includes(previousAssignee);

    // Identify only fields that have actually changed.
    const changedFields = {};
    for (const [key, value] of Object.entries(fields)) {
      if (key === 'archived') {
        const wasArchived = previous.archived === true;
        if (value !== wasArchived) {
          changedFields.archived = value;
          changedFields.archivedAt = value ? new Date() : null;
        }
        continue;
      }
      const previousValue = previous[key] ?? null;
      const nextValue = value ?? null;
      if (nextValue !== previousValue) {
        changedFields[key] = value;
      }
    }

    const assignmentChanged = Object.hasOwn(changedFields, 'assigneeUserId');
    const contentChanged = Object.keys(changedFields).some((key) => key !== 'assigneeUserId');

    if (contentChanged && !canEditAll && !(canEditOwn && isAssignedToCurrentUser)) {
      return forbidden(res, 'You can only edit the content of tasks assigned to you.');
    }

    // If nothing changed (including repeated archive: true), return the existing task unchanged.
    if (!assignmentChanged && !contentChanged) {
      return res.json(previous);
    }

    if (Object.hasOwn(changedFields, 'context') || Object.hasOwn(changedFields, 'contextTool')) {
      changedFields.contextUpdatedAt = new Date();
    }

    const updateQuery = { ...baseQuery };
    if ('archived' in fields) {
      const wasArchived = previous.archived === true;
      updateQuery.archived = wasArchived ? true : { $ne: true };
    }

    if (!canEditAll && contentChanged) {
      updateQuery.assigneeUserId = previous.assigneeUserId;
    } else if (assignmentChanged) {
      updateQuery.assigneeUserId = previousAssignee;
    }

    const task = await Task.findOneAndUpdate(
      updateQuery,
      { $set: changedFields },
      { new: true, runValidators: true },
    );

    if (!task) {
      if ('archived' in fields && (await Task.findOne(baseQuery).lean())) {
        return res.status(409).json({
          error: 'Task archive status changed. Reload and try again.',
        });
      }
      return res.status(409).json({
        error:
          'The task has changed or is no longer available to you. Refresh the board and try again.',
      });
    }

    res.json(task);

    if (changedFields.status && changedFields.status !== previous.status) {
      if (changedFields.status === 'done') logTaskActivity(req, 'marked_done', task);
      else {
        logTaskActivity(req, 'moved', task, {
          detail: STAGE_LABELS[changedFields.status] || changedFields.status,
        });
      }
    }
    if (Object.hasOwn(changedFields, 'description')) {
      logTaskActivity(req, 'updated_description', task);
    }
  });

  // SPRINT 3 - Owners and Project Managers can delete any task; Contributors only their own.
  router.delete('/tasks/:taskId', async (req, res) => {
    const canDeleteAll = canPerform(req, 'delete_tasks');
    const canDeleteOwn = canPerform(req, 'delete_own_tasks');

    if (!canDeleteAll && !canDeleteOwn) {
      return forbidden(res, 'You do not have permission to delete tasks.');
    }

    const query = {
      _id: req.params.taskId,
      projectId: req.params.projectId,
    };

    if (!canDeleteAll) {
      query.assigneeUserId = { $in: assignmentKeys(req.project, req.user) };
    }

    const task = await Task.findOneAndDelete(query);
    if (!task) {
      return res.status(404).json({
        error: 'Task not found or you do not have permission to delete it.',
      });
    }

    await TaskPromptRecord.deleteMany({
      projectId: req.params.projectId,
      taskId: req.params.taskId,
    });

    res.status(204).end();
  });

  // SPRINT 3 - Authorised project members can view deliverables.
  router.get('/deliverables', requirePermission('view_project'), async (req, res) => {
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

  // SPRINT 3 - Contributors, Project Managers, and Owners can edit deliverable links; Observers are read-only.
  router.put('/deliverables/:type', requirePermission('edit_deliverables'), async (req, res) => {
    if (!DELIVERABLES.includes(req.params.type)) {
      return res.status(400).json({ error: 'Invalid deliverable type.' });
    }
    const links = deliverableLinks(req.body);
    const query = { projectId: req.params.projectId, type: req.params.type };
    const group = await Deliverable.findOneAndUpdate(
      query,
      { $set: { links } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    res.json(group);
  });

  // Milestones CRUD (protected by project membership and RBAC).
  function milestoneReviewers(project) {
    return project.members
      .filter((member) => member.email?.trim() && hasPermission(member.role, 'create_tasks'))
      .map((member) => ({ id: member.email.trim().toLowerCase(), name: member.name }));
  }

  function milestoneDefaults(milestone) {
    return {
      definitionOfDone: '',
      requiresReview: true,
      reviewerId: null,
      reviewerNotes: '',
      completedAt: null,
      completedBy: null,
      achievedTaskIds: [],
      ...milestone,
    };
  }

  function milestoneReview(req, milestone, reviewers) {
    const actor = req.currentMember.email?.trim().toLowerCase();
    const reviewer = reviewers.find(({ id }) => id === milestone.reviewerId) ?? null;
    const allowed = Boolean(
      actor &&
      canPerform(req, 'create_tasks') &&
      (reviewer ? reviewer.id === actor : !milestone.requiresReview));
    return { actor, reviewer, allowed };
  }

  function validateMilestoneReviewer(project, fields, reviewers) {
    if (!fields.reviewerId) return true;
    fields.reviewerId = canonicalAssignee(project, fields.reviewerId);
    return reviewers.some(({ id }) => id === fields.reviewerId);
  }

  async function milestoneTasks(projectId, ids) {
    if (!ids.length) return new Map();
    const tasks = await Task.find({ projectId, _id: { $in: ids } })
      .sort({ createdAt: 1 })
      .lean();
    return new Map(
      tasks.map(({ _id, title, status, archived, dueDate, assigneeUserId }) => [
        String(_id),
        {
          _id,
          title,
          status,
          archived: archived === true,
          dueDate: dueDate ?? null,
          assigneeUserId: assigneeUserId ?? null },
      ]),
    );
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

  function withLinkedTasks(req, record, tasks, reviewers) {
    const milestone = milestoneDefaults(record);
    const linkedTasks = (milestone.taskIds ?? [])
      .map((id) => tasks.get(String(id)))
      .filter(Boolean);
    const { reviewer, allowed } = milestoneReview(req, milestone, reviewers);
    const complete = milestone.status === 'complete';
    const missingTaskCount = (milestone.taskIds?.length ?? 0) - linkedTasks.length;
    return {
      ...milestone,
      taskIds: linkedTasks.map(({ _id }) => _id),
      linkedTasks,
      missingTaskCount,
      effectiveReviewer: reviewer,
      canConfirm:
        allowed &&
        !complete &&
        missingTaskCount === 0 &&
        linkedTasks.every(({ status }) => status === 'done'),
      canWithdraw: allowed && complete,
    };
  }

  router.get('/milestones', requirePermission('view_tasks'), async (req, res) => {
    const { projectId } = req.params;
    const milestones = await Milestone.find({ projectId }).sort({ createdAt: 1 }).lean();
    const ids = [...new Set(milestones.flatMap(({ taskIds = [] }) => taskIds.map(String)))];
    const tasks = await milestoneTasks(projectId, ids);
    const reviewers = milestoneReviewers(req.project);
    const items = milestones.map((milestone) => withLinkedTasks(req, milestone, tasks, reviewers));
    res.json({ items, reviewers });
  });

  router.post('/milestones', requirePermission('create_tasks'), async (req, res) => {
    const fields = milestoneFields(req.body);
    const reviewers = milestoneReviewers(req.project);
    if (!validateMilestoneReviewer(req.project, fields, reviewers))
      return res
        .status(400)
        .json({ error: 'Choose a reviewer with milestone editing permission in this project.' });
    const tasks = await validateMilestoneLinks(req.params.projectId, fields);
    const milestone = await Milestone.create({
      ...fields,
      projectId: req.params.projectId,
      status: 'incomplete',
    });
    const record = milestone.toObject?.() ?? milestone;
    res.status(201).json(withLinkedTasks(req, record, tasks ?? new Map(), reviewers));
  });

  router.put('/milestones/:milestoneId', requirePermission('create_tasks'), async (req, res) => {
    const fields = milestoneFields(req.body, true);
    const query = { _id: req.params.milestoneId, projectId: req.params.projectId };
    const previous = await Milestone.findOne(query).lean();
    if (!previous) return res.status(404).json({ error: 'Milestone not found in this project.' });
    const reviewers = milestoneReviewers(req.project);
    if (!validateMilestoneReviewer(req.project, fields, reviewers))
      return res
        .status(400)
        .json({ error: 'Choose a reviewer with milestone editing permission in this project.' });

    const tasks = await validateMilestoneLinks(query.projectId, fields) ??
      await milestoneTasks(query.projectId, previous.taskIds ?? []);
    if (fields.status) {
      const { actor, reviewer, allowed } = milestoneReview(
        req,
        milestoneDefaults(previous),
        reviewers);
      if (!allowed) {
        return forbidden(
          res,
          reviewer
            ? 'Only the assigned reviewer can confirm or withdraw this milestone.'
            : 'Assign an eligible reviewer before confirming or withdrawing this milestone.');
      }
      if (fields.status === previous.status)
        return res
          .status(400)
          .json({ error: 'The milestone already has this confirmation status.' });
      const confirming = fields.status === 'complete';
      if (confirming && tasks.size !== (previous.taskIds?.length ?? 0)) {
        return res
          .status(400)
          .json({
            error:
              'Save the current linked task list before confirming. A linked task was removed.' });
      }
      if (confirming && [...tasks.values()].some(({ status }) => status !== 'done')) {
        return res
          .status(400)
          .json({ error: 'Ensure all linked tasks are Done before confirming.' });
      }
      Object.assign(fields, {
        completedAt: confirming ? new Date() : null,
        completedBy: confirming ? actor : null,
        achievedTaskIds: confirming ? previous.taskIds ?? [] : [],
        reviewerNotes: confirming ? fields.reviewerNotes : '',
      });
    }
    const milestone = await Milestone.findOneAndUpdate(
      { ...query, status: previous.status, updatedAt: previous.updatedAt ?? { $exists: false } },
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!milestone)
      return res.status(409).json({ error: 'This milestone changed. Refresh and try again.' });
    const record = milestone.toObject?.() ?? milestone;
    res.json(withLinkedTasks(req, record, tasks, reviewers));
  });

  router.patch(
    '/milestones/:milestoneId/tasks/:taskId',
    requirePermission('create_tasks'),
    async (req, res) => {
      const { projectId, milestoneId, taskId } = req.params;
      const { linked } = req.body ?? {};
      if (typeof linked !== 'boolean') {
        return res.status(400).json({ error: 'Linked must be true or false.' });
      }
      if (!(await Task.findOne({ projectId, _id: taskId }).lean())) {
        return res.status(404).json({ error: 'Task not found in this project.' });
      }
      const milestone = await Milestone.findOneAndUpdate(
        { projectId, _id: milestoneId },
        linked ? { $addToSet: { taskIds: taskId } } : { $pull: { taskIds: taskId } },
        { new: true, runValidators: true },
      );
      if (!milestone)
        return res.status(404).json({ error: 'Milestone not found in this project.' });
      res.status(204).end();
    });

  router.delete('/milestones/:milestoneId', requirePermission('create_tasks'), async (req, res) => {
    const milestone = await Milestone.findOneAndDelete({
      _id: req.params.milestoneId,
      projectId: req.params.projectId,
    });
    if (!milestone) return res.status(404).json({ error: 'Milestone not found in this project.' });
    res.status(204).end();
  },
  );

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status =
      error.status || (error.name === 'ValidationError' ? 400 : error.code === 11000 ? 409 : 500);

    res.status(status).json({
      error:
        status === 500
          ? 'Could not save or load Kanban data. Please try again.'
          : status === 409
            ? error.message || 'Data changed while saving. Reload and try again.'
            : error.message,
    });
  });

  return router;
}

module.exports = createKanbanRouter;
