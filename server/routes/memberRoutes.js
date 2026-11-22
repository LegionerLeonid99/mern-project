
/**
 * server/routes/memberRoutes.js
 * Purpose: Express router for /api/projects/:projectId/members — handles listing members,
 * inviting new members (owner-only), updating member roles (owner-only), removing members
 * (owner-only, with task reassignment checks), fetching member profile details, and
 * fetching Kanban tasks assigned to a specific member.
 *
 * Fits into: Mounted at /api/projects/:projectId/members in server/index.js (mergeParams:true).
 * Uses Project model (models/Project.js) and Kanban Task model (kanban/models.js).
 * All mutating routes require owner role via requireOwner middleware.
 * The router-level middleware loads the project, validates membership, and attaches
 * req.project, req.currentMember (actor), and req.currentMember.role for authorization.
 *
 * Authorship (from git history across all team branches):
 * Created by Aiysha Asif on 2026-11-19 (origin branch members-page-S2-aiysha, commit "Complete Members backend and Member Profile integration")
 * Contributors:
 *   - Aiysha Asif (1 commit)
 *   - c24059454 (1 commit)
 * Commit history:
 *   2026-11-20 c24059454: Merge origin/members-page-S2-aiysha into Daniil-Sprint2
 *   2026-11-19 Aiysha Asif: Complete Members backend and Member Profile integration
 */

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const { Task } = require('../kanban/models');

const router = express.Router({ mergeParams: true });

// TEMPORARY: Match the demo user in projectRoutes.js.
// Replace this when your team's real login is connected.
const CURRENT_USER = { email: 'demo@example.com' };

const ROLES = [
  'admin',
  'member',
  'developer',
  'observer',
  'designer',
  'senior developer',
  'junior developer',
  'ui designer',
  'tester',
  'project manager',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sends a standardized error response.
 * @param {Object} res - Express response object
 * @param {number} status - HTTP status code
 * @param {string} message - Error message
 * @returns {Object} Express response with { ok: false, error: message }
 */
function sendError(res, status, message) {
  return res.status(status).json({ ok: false, error: message });
}

/**
 * Normalizes an email to lowercase trimmed string.
 * @param {string} value - Raw email input
 * @returns {string} Normalized email
 */
function normaliseEmail(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Finds a member in a project's members array by email (case-insensitive).
 * @param {Project} project - Mongoose project document
 * @param {string} email - Normalized email to search for
 * @returns {Object|undefined} Member subdocument or undefined
 */
function getMember(project, email) {
  return project.members.find(
    (member) => member.email === normaliseEmail(email)
  );
}

/**
 * Formats a member subdocument for API response.
 * @param {Object} member - Member subdocument from project.members
 * @returns {Object} Formatted member with id, userId, name, email, username, role, joinedAt, lastActivityAt
 */
function formatMember(member) {
  return {
    id: member.email,
    userId: member.userId || null,
    name: member.name,
    email: member.email,
    username: member.username || '',
    role: member.role,
    joinedAt: member.joinedAt || null,
    lastActivityAt: member.lastActivityAt || null,
  };
}

// Load the requested project and check demo-user membership.
// Validates projectId format, finds project, checks actor membership (req.user or demo).
// Attaches req.project, req.currentMember (actor), and calls next().
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
router.use(async (req, res, next) => {
  try {
    const { projectId } = req.params;

    if (!mongoose.isValidObjectId(projectId)) {
      return sendError(res, 400, 'Invalid project ID.');
    }

    const project = await Project.findById(projectId);

    if (!project) {
      return sendError(res, 404, 'Project not found.');
    }

    const actorEmail = req.user ? req.user.email : CURRENT_USER.email;
    const currentMember =
      getMember(project, actorEmail) ||
      (req.user ? null : getMember(project, CURRENT_USER.email));

    if (!currentMember && req.method !== 'GET') {
      return sendError(res, 403, 'You are not a member of this project.');
    }

    req.project = project;
    req.currentMember = currentMember || { email: actorEmail, role: 'observer' };
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Middleware: ensures the current member has 'owner' role.
 * Returns 403 if not owner. Attaches nothing, just guards.
 * Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
 */
function requireOwner(req, res, next) {
  if (req.currentMember.role !== 'owner') {
    return sendError(res, 403, 'Only the project owner can manage members.');
  }

  next();
}

// GET /api/projects/:projectId/members
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route GET /api/projects/:projectId/members
 * @param {Object} req - Express request object (req.project attached by router middleware)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: FormattedMember[] }
 * @description Returns all project members formatted via formatMember().
 *   No authorization check beyond router middleware (GET allowed for non-members).
 * @throws {400} Invalid projectId (router middleware)
 * @throws {404} Project not found (router middleware)
 * @throws {500} Unexpected server error
 */
router.get('/', (req, res) => {
  res.json({
    ok: true,
    data: req.project.members.map(formatMember),
  });
});

// POST /api/projects/:projectId/members/invite
// Records an invitation. It does not send an email.
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route POST /api/projects/:projectId/members/invite
 * @param {Object} req - Express request object (req.project, req.currentMember from middleware)
 * @param {string} req.body.email - Email to invite (validated against EMAIL_PATTERN)
 * @param {string} [req.body.role] - Role for invitee (default 'member', must be in ROLES)
 * @param {Object} res - Express response object
 * @returns {Object} 201 { ok: true, data: { email, role, status: 'pending' } }
 * @description requireOwner middleware ensures only owner can invite.
 *   Validates email format and role. Checks not already a member (409) or already invited (409).
 *   Pushes email to project.invites and inviteDetails (with role, invitedAt), saves project.
 * @throws {400} Invalid email or role
 * @throws {403} Not project owner (requireOwner)
 * @throws {409} Email already a member or already invited
 * @throws {500} Unexpected server error
 */
router.post('/invite', requireOwner, async (req, res, next) => {
  try {
    const email = normaliseEmail(req.body.email);
    const role = String(req.body.role || 'member').trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email)) {
      return sendError(res, 400, 'Please enter a valid email address.');
    }

    if (!ROLES.includes(role)) {
      return sendError(res, 400, 'Please select a valid role.');
    }

    if (getMember(req.project, email)) {
      return sendError(res, 409, 'This person is already a project member.');
    }

    if (req.project.invites.includes(email)) {
      return sendError(res, 409, 'This email has already been invited.');
    }

    req.project.invites.push(email);
    req.project.inviteDetails.push({
      email,
      role,
      invitedAt: new Date(),
    });

    await req.project.save();

    res.status(201).json({
      ok: true,
      data: {
        email,
        role,
        status: 'pending',
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/projects/:projectId/members/:memberId/tasks
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route GET /api/projects/:projectId/members/:memberId/tasks
 * @param {Object} req - Express request object (req.project from middleware)
 * @param {string} req.params.memberId - Member email (used as lookup key)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: Task[], meta?: { warning } }
 * @description Finds member by email in project.members. Builds matchers from member's
 *   userId, email, name (filters falsy). Queries KanbanTask collection for tasks in this
 *   project where assigneeUserId matches any matcher. Returns tasks (lean).
 *   If no matchers (member not linked to userId), returns empty array with warning meta.
 * @throws {404} Member not found in project
 * @throws {500} Unexpected server error
 */
router.get('/:memberId/tasks', async (req, res, next) => {
  try {
    const member = getMember(req.project, req.params.memberId);

    if (!member) {
      return sendError(res, 404, 'Member not found.');
    }

    const matchers = [member.userId, member.email, member.name]
      .filter(Boolean)
      .map((value) => String(value));

    if (matchers.length === 0) {
      return res.json({
        ok: true,
        data: [],
        meta: {
          warning: 'This member is not linked to a user ID yet.',
        },
      });
    }

    const tasks = await Task.find({
      projectId: String(req.project._id),
      assigneeUserId: { $in: matchers },
    }).lean();

    res.json({ ok: true, data: tasks });
  } catch (error) {
    next(error);
  }
});

// GET /api/projects/:projectId/members/:memberId
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route GET /api/projects/:projectId/members/:memberId
 * @param {Object} req - Express request object (req.project from middleware)
 * @param {string} req.params.memberId - Member email (used as lookup key)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: FormattedMember }
 * @description Finds member by email in project.members. Returns formatted member.
 *   No owner check (any member can view profiles).
 * @throws {404} Member not found in project
 * @throws {500} Unexpected server error
 */
router.get('/:memberId', (req, res) => {
  const member = getMember(req.project, req.params.memberId);

  if (!member) {
    return sendError(res, 404, 'Member not found.');
  }

  res.json({
    ok: true,
    data: formatMember(member),
  });
});

// PATCH /api/projects/:projectId/members/:memberId
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route PATCH /api/projects/:projectId/members/:memberId
 * @param {Object} req - Express request object (req.project, req.currentMember from middleware)
 * @param {string} req.params.memberId - Member email to update
 * @param {string} req.body.role - New role (must be in ROLES)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: FormattedMember }
 * @description requireOwner middleware ensures only owner can update roles.
 *   Finds member by email. Prevents changing owner role (403).
 *   Validates new role against ROLES. Updates member.role, saves project, returns formatted.
 * @throws {400} Invalid role
 * @throws {403} Not owner, or attempting to change owner's role
 * @throws {404} Member not found
 * @throws {500} Unexpected server error
 */
router.patch('/:memberId', requireOwner, async (req, res, next) => {
  try {
    const member = getMember(req.project, req.params.memberId);

    if (!member) {
      return sendError(res, 404, 'Member not found.');
    }

    if (member.role === 'owner') {
      return sendError(res, 403, 'The project owner role cannot be changed.');
    }

    const role = String(req.body.role || '').trim().toLowerCase();

    if (!ROLES.includes(role)) {
      return sendError(res, 400, 'Please select a valid role.');
    }

    member.role = role;

    await req.project.save();

    res.json({
      ok: true,
      data: formatMember(member),
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/projects/:projectId/members/:memberId
// Added by Aiysha Asif on 2026-11-19 (Complete Members backend and Member Profile integration)
/**
 * @route DELETE /api/projects/:projectId/members/:memberId
 * @param {Object} req - Express request object (req.project, req.currentMember from middleware)
 * @param {string} req.params.memberId - Member email to remove
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { removed: true, email } }
 * @description requireOwner middleware ensures only owner can remove members.
 *   Finds member by email. Prevents removing owner (403).
 *   Builds matchers from userId, email, name. If no matchers (no userId linked), 409.
 *   Checks for assigned Kanban tasks via Task.exists(). If tasks exist, 409.
 *   Filters member from project.members, saves, returns removal confirmation.
 * @throws {403} Not owner, or attempting to remove owner
 * @throws {404} Member not found
 * @throws {409} Member has no linked userId, or has assigned tasks
 * @throws {500} Unexpected server error
 */
router.delete('/:memberId', requireOwner, async (req, res, next) => {
  try {
    const member = getMember(req.project, req.params.memberId);

    if (!member) {
      return sendError(res, 404, 'Member not found.');
    }

    if (member.role === 'owner') {
      return sendError(res, 403, 'The project owner cannot be removed.');
    }

    const matchers = [member.userId, member.email, member.name]
      .filter(Boolean)
      .map((value) => String(value));

    if (matchers.length === 0) {
      return sendError(
        res,
        409,
        'Cannot remove this member until their user ID is linked and assigned tasks can be checked.'
      );
    }

    const assignedTask = await Task.exists({
      projectId: String(req.project._id),
      assigneeUserId: { $in: matchers },
    });

    if (assignedTask) {
      return sendError(
        res,
        409,
        'This member has assigned tasks. Reassign their tasks before removing them.'
      );
    }

    req.project.members = req.project.members.filter(
      (item) => item.email !== member.email
    );

    await req.project.save();

    res.json({
      ok: true,
      data: {
        removed: true,
        email: member.email,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Handle unexpected errors using the team's response format.
/**
 * @param {Error} error - Unexpected error
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware
 * @returns {Object} 500 { ok: false, error: 'Something went wrong on the server.' }
 * @description Logs error to console. Returns generic error message (no details leaked).
 */
router.use((error, req, res, next) => {
  console.error('Members route error:', error);

  res.status(500).json({
    ok: false,
    error: 'Something went wrong on the server.',
  });
});

module.exports = router;
