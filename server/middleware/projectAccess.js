// server/middleware/projectAccess.js  -240292913
// SPRINT 3 - Reusable project membership access middleware.
// Ensures that authenticated users can only access projects
// that they are registered members of.

const mongoose = require('mongoose');
const Project = require('../models/Project');

// Load the requested project and identify the authenticated member.
async function requireProjectMember(req, res, next) {
  try {
    // Ensure the user is authenticated.
    if (!req.user || !req.user._id) {
      return res.status(401).json({
        ok: false,
        error: 'Please sign in first.',
      });
    }

    const { projectId } = req.params;

    // Validate the project ID before querying MongoDB.
    if (!mongoose.isValidObjectId(projectId)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid project ID.',
      });
    }

    // Retrieve the requested project.
    const project = await Project.findById(projectId);

    if (!project) {
      return res.status(404).json({
        ok: false,
        error: 'Project not found.',
      });
    }

    // Identify the authenticated user through their registered ID, with an email
    // fallback so seeded/legacy projects without members[].userId remain accessible
    // (matching projectRoutes.js findCurrentMember).
    const userId = String(req.user._id);
    const userEmail = String(req.user.email || '').trim().toLowerCase();

    // Find the user's membership within this specific project.
    const currentMember = project.members.find(
      (member) =>
        (member.userId && String(member.userId) === userId) ||
        (userEmail &&
          member.email &&
          String(member.email).trim().toLowerCase() === userEmail)
    );

    // Reject users who are not registered members of this project.
    if (!currentMember) {
      return res.status(403).json({
        ok: false,
        error: 'You are not a member of this project.',
      });
    }

    // Attach project and membership information to the request
    // so that the RBAC middleware and route handlers can use it.
    req.project = project;
    req.currentMember = currentMember;

    // Continue to the next middleware or route.
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  requireProjectMember,
};