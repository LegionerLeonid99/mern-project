// server/utils/projectAccess.js
// Shared by the routes that live under /api/projects/:projectId (Prompt Library, Task Archive).
// It answers one question: is the person asking a member of this project?

const mongoose = require('mongoose');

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
  if (!project || !project.members.some((member) => member.email === actorEmail(req))) {
    throw httpError(404, 'Project not found.');
  }
  return project;
}

module.exports = { httpError, actorEmail, findProjectForMember };