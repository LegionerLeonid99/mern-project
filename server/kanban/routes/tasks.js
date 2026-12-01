// Project task operations, assignment, and task activity.
const { requirePermission } = require('../../middleware/projectPermissions');
const { STAGE_LABELS, taskFields, promptRecordFields } = require('../validation');
const { issueInitialBriefingGrant } = require('../initialBriefingGrant');
const { canReassignTask } = require('../taskAssignment');
const {
  assignmentKeys,
  canEditCurrentBriefing,
  canonicalAssignee,
  canPerform,
  forbidden,
  REASSIGN_DENIED,
} = require('../routeHelpers');

function registerTasks(router, { Task, TaskPromptRecord, logTaskActivity }) {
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

    await TaskPromptRecord.deleteMany({
      projectId: req.params.projectId,
      taskId: req.params.taskId,
    });

    res.status(204).end();
  });
}

module.exports = registerTasks;
