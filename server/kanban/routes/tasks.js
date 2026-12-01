// Project task operations, assignment, and task activity.
const mongoose = require('mongoose');
const { hasPermission, requirePermission } = require('../../middleware/projectPermissions');
const { STAGE_LABELS, taskFields, promptRecordFields } = require('../validation');
const { issueInitialBriefingGrant } = require('../initialBriefingGrant');
const { canReassignTask } = require('../taskAssignment');
const User = require('../../models/User');
const emailService = require('../../services/emailService');
const {
  actorFromReq,
  assignmentKeys,
  canEditCurrentBriefing,
  canonicalAssignee,
  canPerform,
  forbidden,
  REASSIGN_DENIED,
} = require('../routeHelpers');

async function notifyTaskAssigned(req, task) {
  if (mongoose.connection.readyState !== 1 || !task?.assigneeUserId) return;
  try {
    const targetEmail = String(task.assigneeUserId).trim().toLowerCase();
    if (!targetEmail) return;
    const actor = actorFromReq(req);
    if (actor.email && actor.email.trim().toLowerCase() === targetEmail) return;
    const assigneeUser = await User.findOne({ email: targetEmail }).lean();
    if (!assigneeUser) return;
    const projectName = req.project?.name || req.params.projectId;
    await emailService.sendTaskAssignedEmail(assigneeUser, {
      actorName: actor.name,
      taskTitle: task.title,
      projectName,
      dueDate: task.dueDate || null,
    });
  } catch (err) {
    console.error('Task assignment email failed:', err.message);
  }
}

function isEligibleAssignee(member) {
  return Boolean(member?.email?.trim()) && hasPermission(member.role, 'edit_own_tasks');
}

function taskAssigneeEmail(project, value) {
  const email = canonicalAssignee(project, value);
  if (email === null) return null;
  if (email === undefined) {
    throw Object.assign(new Error('The assignee must be a registered member of this project.'), {
      status: 400,
    });
  }
  const member = project.members.find((item) => item.email?.trim().toLowerCase() === email);
  if (!isEligibleAssignee(member)) {
    throw Object.assign(new Error('The assignee must have permission to work on project tasks.'), {
      status: 400,
    });
  }
  return email;
}

function registerTasks(router, { Task, TaskComment, TaskPromptRecord, logTaskActivity }) {
  router.get('/task-assignees', requirePermission('view_tasks'), (req, res) => {
    res.json(
      req.project.members.filter(isEligibleAssignee).map(({ email, name }) => ({
        email: email.trim().toLowerCase(),
        name: name || email,
      })),
    );
  });

  router.get('/tasks', requirePermission('view_tasks'), async (req, res) => {
    // $ne keeps older tasks visible when they have no archived field.
    const query = { projectId: req.params.projectId, archived: { $ne: true } };
    await Task.ensureTaskNumbers(query.projectId);
    res.json(await Task.find(query).sort({ createdAt: 1 }).lean());
  });

  router.post('/tasks', requirePermission('create_tasks'), async (req, res) => {
    const fields = taskFields(req.body);
    const initialBriefing =
      req.body.initialBriefing == null
        ? null
        : promptRecordFields(req.body.initialBriefing, false, false);

    if (fields.assigneeUserId && !canPerform(req, 'assign_tasks')) {
      return forbidden(res, 'You do not have permission to assign tasks.');
    }

    fields.assigneeUserId = taskAssigneeEmail(req.project, fields.assigneeUserId);

    const now = new Date();
    const task = await Task.create({
      ...fields,
      projectId: req.params.projectId,
      createdDate: now.toISOString().slice(0, 10),
      ...(fields.archived === true ? { archivedAt: now } : {}),
    });

    if (initialBriefing && !canEditCurrentBriefing(req, task)) {
      const scope = { projectId: req.params.projectId, taskId: String(task._id) };
      const response = typeof task.toJSON === 'function' ? task.toJSON() : task;
      res.status(201).json({
        ...response,
        initialBriefingGrant: issueInitialBriefingGrant(req.user._id, scope, initialBriefing),
      });
    } else {
      res.status(201).json(task);
    }
    logTaskActivity(req, 'created', task);
  });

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
      fields.assigneeUserId = taskAssigneeEmail(req.project, fields.assigneeUserId);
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

    const updateQuery = { ...baseQuery };
    if ('archived' in fields) {
      const wasArchived = previous.archived === true;
      updateQuery.archived = wasArchived ? true : { $ne: true };
    }

    // Check the original assignee again at write time in case another request reassigned the task.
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
    if (
      assignmentChanged &&
      task.assigneeUserId &&
      task.assigneeUserId !== previousAssignee &&
      task.assigneeUserId !== actorFromReq(req).email
    ) {
      logTaskActivity(req, 'assigned', task, { detail: task.assigneeUserId });
      notifyTaskAssigned(req, task);
    }
  });

  // Owners and project managers can delete any task. Contributors can only delete their own.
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

    const taskScope = {
      projectId: req.params.projectId,
      taskId: req.params.taskId,
    };
    await Promise.all([TaskPromptRecord.deleteMany(taskScope), TaskComment.deleteMany(taskScope)]);

    res.status(204).end();
  });
}

module.exports = registerTasks;
