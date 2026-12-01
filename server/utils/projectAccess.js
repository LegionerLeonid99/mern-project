// server/utils/projectAccess.js
// Shared by the routes that live under /api/projects/:projectId (Prompt Library, Task Archive).
// It answers two questions: is the person asking a member of this project, and what may they do there?

const mongoose = require('mongoose');
const { hasPermission } = require('../middleware/projectPermissions');

// Same demo fallback as projectRoutes.js: when nobody is signed in, we act as the demo user.
const CURRENT_USER = { email: 'demo@example.com' };

// Makes an error that carries an HTTP status code. The router's error handler sends it.
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// The email of the person asking (the signed-in user, else the demo user).
function actorEmail(req) {
  return req.user ? req.user.email : CURRENT_USER.email;
}

// Finds the project, but only if the person asking is a member of it.
// Someone else's project gives the same "not found" as a project that does not exist,
// so the error does not reveal which ids are real.
async function findProjectForMember(Project, projectId, req) {
  if (!mongoose.isValidObjectId(projectId)) throw httpError(400, 'That project id is not valid.');
  const project = await Project.findById(projectId).lean();
  const email = actorEmail(req).toLowerCase();
  if (!project || !project.members.some((member) => String(member.email || '').toLowerCase() === email)) {
    throw httpError(404, 'Project not found.');
  }
  return project;
}

// The member entry of the person asking, or undefined.
function currentMember(project, req) {
  const email = actorEmail(req).toLowerCase();
  return project.members.find((member) => String(member.email || '').toLowerCase() === email);
}

// A member saved without a role counts as a plain "member" (the same default as the Project model).
function roleOf(member) {
  return member ? member.role || 'member' : '';
}

// Is the task assigned to the person asking? An assignee is saved as an email (older tasks may hold a user id).
function isAssignedTo(task, req) {
  if (!task.assigneeUserId) return false;
  const assignee = String(task.assigneeUserId).toLowerCase();
  return assignee === actorEmail(req).toLowerCase() || (Boolean(req.user) && assignee === String(req.user._id).toLowerCase());
}

// Can this member do something to this task? allPermission is for any task (like edit_all_tasks),
// ownPermission only for tasks assigned to them (like edit_own_tasks). Same rule as the Kanban board.
function canOnTask(member, task, req, allPermission, ownPermission) {
  if (!member) return false;
  const role = roleOf(member);
  return hasPermission(role, allPermission) || (hasPermission(role, ownPermission) && isAssignedTo(task, req));
}

// Same rule as Fontaine's prompt record routes: the author of a record or the project owner can delete it.
function canDeletePrompt(project, authorId, req) {
  const member = project ? currentMember(project, req) : null;
  if (!member) return false;
  if (roleOf(member) === 'owner') return true;
  return Boolean(authorId) && Boolean(req.user) && String(authorId) === String(req.user._id);
}

module.exports = {
  httpError,
  actorEmail,
  findProjectForMember,
  currentMember,
  roleOf,
  canOnTask,
  canDeletePrompt,
};