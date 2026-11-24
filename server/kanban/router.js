const express = require('express');
const mongoose = require('mongoose');
const { DELIVERABLES, taskFields, deliverableLinks } = require('./validation');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { requireAuth } = require('../middleware/auth');
const { requireProjectMember } = require('../middleware/projectAccess');
const {
  hasPermission,
  requirePermission,
} = require('../middleware/projectPermissions');

// SPRINT 3 - Check permissions using the authenticated project member.
function canPerform(req, permission) {
  return hasPermission(req.currentMember?.role, permission);
}

// SPRINT 3 - Return permission errors using the Kanban response format.
function forbidden(res, message) {
  return res.status(403).json({ error: message });
}

// SPRINT 3 - Only allow assignments to registered project members.
// Unassigned tasks are still supported.
function isValidAssignee(project, assigneeUserId) {
  if (assigneeUserId === null) return true;

  return project.members.some(
    (member) =>
      member.userId &&
      String(member.userId) === String(assigneeUserId)
  );
}

// Dependency injection lets the HTTP contract be tested without
// writing to the team's database.
function createKanbanRouter({
  Task,
  Deliverable,
  isReady = () => mongoose.connection.readyState === 1,
}) {
  const router = express.Router({ mergeParams: true });

  router.use((req, res, next) => {
    if (
      !req.params.projectId?.trim() ||
      req.params.projectId.length > 200
    ) {
      return res.status(400).json({
        error: 'Invalid project ID.',
      });
    }

    if (!isReady()) {
      return res.status(503).json({
        error: 'Database is unavailable. Please try again later.',
      });
    }

    next();
  });

  // SPRINT 3 - Protect every Kanban endpoint.
  // Only authenticated members can access a project's Kanban data.
  router.use(requireAuth);
  router.use(requireProjectMember);

  router.param('taskId', (req, res, next, id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return res.status(400).json({
        error: 'Invalid task ID.',
      });
    }

    next();
  });

  // SPRINT 3 - All authorised project roles can view tasks.
  router.get(
    '/tasks',
    requirePermission('view_tasks'),
    async (req, res) => {
      res.json(
        await Task.find({
          projectId: req.params.projectId,
        })
          .sort({ createdAt: 1 })
          .lean()
      );
    }
  );

  // SPRINT 3 - Observers cannot create tasks.
  router.post(
    '/tasks',
    requirePermission('create_tasks'),
    async (req, res) => {
      const fields = taskFields(req.body);

      // SPRINT 3 - All contributor roles, Project Managers
      // and Owners can assign tasks during creation.
      if (
        fields.assigneeUserId &&
        !canPerform(req, 'assign_tasks')
      ) {
        return forbidden(
          res,
          'You do not have permission to assign tasks.'
        );
      }

      // SPRINT 3 - Prevent assignments to users outside the project.
      if (
        !isValidAssignee(
          req.project,
          fields.assigneeUserId
        )
      ) {
        return res.status(400).json({
          error: 'The assignee must be a registered member of this project.',
        });
      }

      const now = new Date();

      const task = await Task.create({
        ...fields,
        projectId: req.params.projectId,
        createdDate: now.toISOString().slice(0, 10),
        contextUpdatedAt:
          fields.context || fields.contextTool
            ? now
            : null,
      });

      res.status(201).json(task);
    }
  );

  // SPRINT 3 - Enforce task editing permissions.
  // Owners and Project Managers can edit all tasks.
  // Contributors can only edit the content of their own assigned tasks.
  // Contributors can independently assign and reassign project tasks.
  // Observers cannot edit or assign tasks.
  router.patch('/tasks/:taskId', async (req, res) => {
    const canEditAll = canPerform(req, 'edit_all_tasks');
    const canEditOwn = canPerform(req, 'edit_own_tasks');
    const canAssign = canPerform(req, 'assign_tasks');

    // SPRINT 3 - Assignment and editing are independent permissions.
    if (!canEditAll && !canEditOwn && !canAssign) {
      return forbidden(
        res,
        'You do not have permission to edit or assign tasks.'
      );
    }

    const fields = taskFields(req.body, true);

    const query = {
      _id: req.params.taskId,
      projectId: req.params.projectId,
    };

    const previous = await Task.findOne(query).lean();

    if (!previous) {
      return res.status(404).json({
        error: 'Task not found in this project.',
      });
    }

    // SPRINT 3 - Identify task ownership using the authenticated user ID.
    // Names and unverified email addresses are not used for authorisation.
    const actorId = String(req.user._id);

    const previousAssignee =
      previous.assigneeUserId == null
        ? null
        : String(previous.assigneeUserId);

    const isAssignedToCurrentUser =
      previousAssignee === actorId;

    // SPRINT 3 - Identify only fields that have actually changed.
    // The existing TaskModal submits the whole form, including
    // fields that the user has not modified.
    const changedFields = {};

    for (const [key, value] of Object.entries(fields)) {
      const previousValue = previous[key] ?? null;
      const nextValue = value ?? null;

      if (nextValue !== previousValue) {
        changedFields[key] = value;
      }
    }

    // SPRINT 3 - Separate assignment changes from content changes.
    const assignmentChanged =
      Object.hasOwn(changedFields, 'assigneeUserId');

    const contentChanged = Object.keys(changedFields).some(
      (key) => key !== 'assigneeUserId'
    );

    // SPRINT 3 - Contributors may edit task content only when
    // the task was already assigned to them before this request.
    // Assigning a task to themselves in the same request does not
    // grant permission to modify its protected content.
    if (
      contentChanged &&
      !canEditAll &&
      !(canEditOwn && isAssignedToCurrentUser)
    ) {
      return forbidden(
        res,
        'You can only edit the content of tasks assigned to you.'
      );
    }

    // SPRINT 3 - Restrict assignment changes independently
    // from general task editing.
    if (assignmentChanged) {
      if (!canAssign) {
        return forbidden(
          res,
          'You do not have permission to change task assignments.'
        );
      }

      // SPRINT 3 - Prevent cross-project assignments.
      if (
        !isValidAssignee(
          req.project,
          changedFields.assigneeUserId
        )
      ) {
        return res.status(400).json({
          error: 'The assignee must be a registered member of this project.',
        });
      }
    }

    // SPRINT 3 - If nothing has changed, return the existing task.
    // Avoid unnecessary database writes.
    if (!assignmentChanged && !contentChanged) {
      return res.json(previous);
    }

    // Preserve context timestamp behaviour.
    if (
      Object.hasOwn(changedFields, 'context') ||
      Object.hasOwn(changedFields, 'contextTool')
    ) {
      changedFields.contextUpdatedAt = new Date();
    }

    // SPRINT 3 - Keep the assignment restriction in the update query.
    // This prevents contributors from updating task content if it
    // has been reassigned since the original permission check.
    if (!canEditAll && contentChanged) {
      query.assigneeUserId = actorId;
    } else if (assignmentChanged) {
      // SPRINT 3 - Prevent concurrent assignment changes from
      // silently overwriting a more recent assignment.
      query.assigneeUserId = previousAssignee;
    }

    const task = await Task.findOneAndUpdate(
      query,
      { $set: changedFields },
      { returnDocument: 'after', runValidators: true }
    );

    if (!task) {
      return res.status(409).json({
        error: 'The task has changed or is no longer available to you. Refresh the board and try again.',
      });
    }

    res.json(task);
  });

  // SPRINT 3 - Owners and Project Managers can delete any task.
  // Contributors can delete only tasks currently assigned to them.
  // Observers cannot delete tasks.
  router.delete(
    '/tasks/:taskId',
    async (req, res) => {
      const canDeleteAll = canPerform(req, 'delete_tasks');
      const canDeleteOwn = canPerform(req, 'delete_own_tasks');

      // SPRINT 3 - Deny users without either deletion permission.
      if (!canDeleteAll && !canDeleteOwn) {
        return forbidden(
          res,
          'You do not have permission to delete tasks.'
        );
      }

      // SPRINT 3 - Always scope deletion to the current project.
      const query = {
        _id: req.params.taskId,
        projectId: req.params.projectId,
      };

      // SPRINT 3 - For contributors, enforce ownership directly
      // inside the database deletion query.
      //
      // This prevents a task from being deleted if another user
      // reassigns it before the deletion operation completes.
      if (!canDeleteAll) {
        query.assigneeUserId = String(req.user._id);
      }

      const task = await Task.findOneAndDelete(query);

      if (!task) {
        // SPRINT 3 - Do not reveal whether an inaccessible
        // task exists in this project.
        return res.status(404).json({
          error: 'Task not found or you do not have permission to delete it.',
        });
      }

      // SPRINT 3 - Task deletion audit logging will be
      // added in the dedicated audit-log implementation.
      res.status(204).end();
    }
  );

  // SPRINT 3 - Authorised project members can view deliverables.
  router.get(
    '/deliverables',
    requirePermission('view_project'),
    async (req, res) => {
      const saved = await Deliverable.find({
        projectId: req.params.projectId,
      }).lean();

      res.json(
        DELIVERABLES.map(
          (type) =>
            saved.find((item) => item.type === type) || {
              projectId: req.params.projectId,
              type,
              links: [],
            }
        )
      );
    }
  );

  // SPRINT 3 - All contributors, Project Managers and Owners
  // can add, edit and remove deliverable links.
  // Observers retain read-only access.
  //
  // edit_deliverables is deliberately separate from edit_project,
  // so contributors cannot change project names or descriptions.
  router.put(
    '/deliverables/:type',
    requirePermission('edit_deliverables'),
    async (req, res) => {
      if (!DELIVERABLES.includes(req.params.type)) {
        return res.status(400).json({
          error: 'Invalid deliverable type.',
        });
      }

      const links = deliverableLinks(req.body);

      const query = {
        projectId: req.params.projectId,
        type: req.params.type,
      };

      const group = await Deliverable.findOneAndUpdate(
        query,
        { $set: { links } },
        {
          returnDocument: 'after',
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        }
      );

      res.json(group);
    }
  );

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status =
      error.status ||
      (error.name === 'ValidationError'
        ? 400
        : error.code === 11000
          ? 409
          : 500);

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