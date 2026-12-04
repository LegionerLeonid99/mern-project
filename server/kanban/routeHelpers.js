// Shared project membership, permissions, assignee resolution, and task activity.
const mongoose = require('mongoose');
const { requireAuth } = require('../middleware/auth');
const { hasPermission } = require('../middleware/projectPermissions');
const { logActivity } = require('../utils/activityLog');

const DEMO_ACTOR = { email: 'demo@example.com', name: 'Demo User' };
const REASSIGN_DENIED =
  'Only the current assignee or a project manager or owner can reassign this task.';

function actorFromReq(req) {
  return req.user ? { email: req.user.email, name: req.user.name } : DEMO_ACTOR;
}

function canPerform(req, permission) {
  return hasPermission(req.currentMember?.role, permission);
}

function isProjectOwner(member) {
  return member?.role?.trim().toLowerCase() === 'owner';
}

function forbidden(res, message) {
  return res.status(403).json({ error: message });
}

// Accept email matches so membership records without a user ID still grant access.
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

// Include legacy IDs so ownership checks work before an older task is reassigned.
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

// Store new assignments as lowercase email for consistent matching with project members.
// Keep null for an unassigned task and undefined for an assignee outside the project.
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

function membershipQuery(user) {
  return {
    $or: [{ 'members.userId': String(user._id) }, { 'members.email': user.email }],
  };
}

function canEditCurrentBriefing(req, task = req.promptRecordTask) {
  const assignee = task.assigneeUserId;
  return (
    canPerform(req, 'edit_all_tasks') ||
    (canPerform(req, 'edit_own_tasks') &&
      assignee != null &&
      assignmentKeys(req.project, req.user).includes(String(assignee)))
  );
}

function registerProjectMembership(router, Project) {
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
}

function createTaskActivityLogger(Project) {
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

  return logTaskActivity;
}

module.exports = {
  actorFromReq,
  assignmentKeys,
  canEditCurrentBriefing,
  canPerform,
  canonicalAssignee,
  createTaskActivityLogger,
  findProjectMember,
  forbidden,
  isProjectOwner,
  membershipQuery,
  registerProjectMembership,
  REASSIGN_DENIED,
};
