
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

function sendError(res, status, message) {
  return res.status(status).json({ ok: false, error: message });
}

function normaliseEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function getMember(project, email) {
  return project.members.find(
    (member) => member.email === normaliseEmail(email)
  );
}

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

function requireOwner(req, res, next) {
  if (req.currentMember.role !== 'owner') {
    return sendError(res, 403, 'Only the project owner can manage members.');
  }

  next();
}

// GET /api/projects/:projectId/members
router.get('/', (req, res) => {
  res.json({
    ok: true,
    data: req.project.members.map(formatMember),
  });
});

// POST /api/projects/:projectId/members/invite
// Records an invitation. It does not send an email.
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
router.use((error, req, res, next) => {
  console.error('Members route error:', error);

  res.status(500).json({
    ok: false,
    error: 'Something went wrong on the server.',
  });
});

module.exports = router;
