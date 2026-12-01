// Assigned tasks across projects and Personal Calendar updates.
const mongoose = require('mongoose');
const { requireAuth } = require('../../middleware/auth');
const { hasPermission, getPermissions } = require('../../middleware/projectPermissions');
const { STAGE_LABELS, taskFields } = require('../validation');
const { canReassignTask } = require('../taskAssignment');
const {
  assignmentKeys,
  canonicalAssignee,
  findProjectMember,
  forbidden,
  membershipQuery,
  REASSIGN_DENIED,
} = require('../routeHelpers');

function registerPersonalCalendar(router, { Project, Task, logTaskActivity }) {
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
    });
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
}

module.exports = registerPersonalCalendar;
