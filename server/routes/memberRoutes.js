/**
 * server/routes/memberRoutes.js
 *
 * Handles project member management, including viewing members,
 * inviting new members, cancelling invitations, changing roles,
 * removing members and retrieving member profile information.
 *
 * SPRINT 3 - Role-Based Access Control and Member Management.
 * Introduced authenticated project membership, role-specific
 * permissions and secure project invitation workflows.
 *
 * SPRINT 4 - Member Activity Tracking.
 * Records the authenticated member's latest activity within
 * the Members functionality and stores the timestamp in MongoDB.
 *
 * Activity is recorded after authorised page visits and successful
 * member management actions. Only the member performing the action
 * has their activity timestamp updated.
 *
 * Existing authentication, permissions and invitation functionality
 * are preserved.
 *
 */
const express = require('express');
const { Task } = require('../kanban/models');

// SPRINT 3 - Authentication and Role-Based Access Control.
const { requireAuth } = require('../middleware/auth');
const { requireProjectMember } = require('../middleware/projectAccess');
const {
  requirePermission,
  getPermissions,
} = require('../middleware/projectPermissions');

// SPRINT 3 - Project model for atomic invitation updates.
const Project = require('../models/Project');

// SPRINT 3 - Secure invitation token utilities.
const {
  createInvitationToken,
  isInvitationExpired,
} = require('../utils/invitationTokens');
const emailService = require('../services/emailService');

// SPRINT 4 - Reuse project-specific member activity tracking.
const { updateMemberActivity } = require('../utils/memberActivity');

const router = express.Router({ mergeParams: true });

// SPRINT 4 - Record the authenticated member's latest activity.
// This helper is shared by the Members route handlers to avoid
// repeating the same activity tracking logic in every endpoint.
async function recordMemberActivity(req) {
  try {
    // Use the authenticated user's ID and the current project's ID.
    // This ensures activity is recorded for the correct project member.
    const activityTime = await updateMemberActivity(
      req.project._id,
      req.user._id
    );

    // Update the member information held in the current request
    // so the frontend can display the latest activity immediately
    // without requiring another database request.
    if (
      activityTime &&
      (
        !req.currentMember.lastActivityAt ||
        activityTime > req.currentMember.lastActivityAt
      )
    ) {
      req.currentMember.lastActivityAt = activityTime;
    }
  } catch (error) {
    // Activity tracking is a supporting feature.
    // If recording activity fails, log the error without causing
    // an otherwise successful member management action to fail.
    console.error('Member activity update failed:', error.name);
  }
}
// SPRINT 3 - Supported roles for invitations and role changes.
// Owner is protected and cannot be assigned here.
// Legacy admin is excluded from new role assignments.
const ROLES = [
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

// SPRINT 3 - Roles that a Project Manager can invite or remove.
const MANAGEABLE_ROLES = [
  'member',
  'developer',
  'observer',
  'designer',
  'senior developer',
  'junior developer',
  'ui designer',
  'tester',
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

// SPRINT 3 - Protect every Members endpoint.
// The user must be authenticated and belong to the requested project.
// Replaces the temporary demo-user membership checks.
router.use(requireAuth);
router.use(requireProjectMember);

// SPRINT 3 - Check whether the current member can manage a target role.
// Owners can manage non-owner roles.
// Project Managers can only manage permitted contributor roles.
function canManageRole(currentMember, targetRole) {
  if (targetRole === 'owner') {
    return false;
  }

  if (currentMember.role === 'owner') {
    return true;
  }

  if (currentMember.role === 'project manager') {
    return MANAGEABLE_ROLES.includes(targetRole);
  }

  return false;
}

// GET /api/projects/:projectId/members
// SPRINT 3 - Require permission to view project members.
router.get(
  '/',
  requirePermission('view_members'),
  async (req, res) => {
    // SPRINT 4 - Record an authorised Members page visit.
    await recordMemberActivity(req);

    res.set('Cache-Control', 'no-store');

    res.json({
      ok: true,
      data: req.project.members.map(formatMember),

      // SPRINT 3 - Return the authenticated member's role and permissions.
      // The frontend can use these to display permitted actions.
      meta: {
        currentMember: formatMember(req.currentMember),
        permissions: getPermissions(req.currentMember.role),
      },
    });
  }
);

// POST /api/projects/:projectId/members/invite
// Records an invitation. It does not send an email.
// SPRINT 3 - Owners and permitted Project Managers can invite members.
// SPRINT 3 - Generate secure, expiring invitation tokens.
router.post(
  '/invite',
  requirePermission('invite_members'),
  async (req, res, next) => {
    try {
      const email = normaliseEmail(req.body.email);
      const role = String(req.body.role || 'member')
        .trim()
        .toLowerCase();

      if (!EMAIL_PATTERN.test(email)) {
        return sendError(
          res,
          400,
          'Please enter a valid email address.'
        );
      }

      if (!ROLES.includes(role)) {
        return sendError(
          res,
          400,
          'Please select a valid role.'
        );
      }

      // SPRINT 3 - Prevent users from inviting roles above their authority.
      if (!canManageRole(req.currentMember, role)) {
        return sendError(
          res,
          403,
          'You do not have permission to invite a member with this role.'
        );
      }

      // SPRINT 3 - Prevent new invitations to archived projects.
      if (req.project.archived) {
        return sendError(
          res,
          409,
          'Restore this project before inviting new members.'
        );
      }

      if (getMember(req.project, email)) {
        return sendError(
          res,
          409,
          'This person is already a project member.'
        );
      }

      // SPRINT 3 - Explicitly retrieve hidden invitation token hashes.
      // These hashes must never be returned to the frontend.
      const project = await Project.findById(req.project._id)
        .select('+inviteDetails.tokenHash')
        .lean();

      if (!project) {
        return sendError(res, 404, 'Project not found.');
      }

      const existingInvitations = (project.inviteDetails || []).filter(
        (invitation) => invitation.email === email
      );

      // SPRINT 3 - Check permission to replace existing invitations.
      if (
        existingInvitations.some(
          (invitation) =>
            !canManageRole(req.currentMember, invitation.role)
        )
      ) {
        return sendError(
          res,
          403,
          'You do not have permission to replace this invitation.'
        );
      }

      // SPRINT 3 - Prevent duplicate active secure invitations.
      const activeInvitation = existingInvitations.find(
        (invitation) =>
          invitation.tokenHash &&
          !isInvitationExpired(invitation.expiresAt)
      );

      if (activeInvitation) {
        return sendError(
          res,
          409,
          'This email already has an active invitation.'
        );
      }

      // SPRINT 3 - Identify expired or legacy invitations.
      const isReissue =
        (project.invites || []).includes(email) ||
        existingInvitations.length > 0;

      // SPRINT 3 - Generate a secure invitation token.
      const { token, tokenHash, expiresAt } =
        createInvitationToken();

      const actorId = String(req.user._id);
      const now = new Date();

      const newInvitation = {
        email,
        role,
        invitedAt: now,
        invitedBy: actorId,
        tokenHash,
        expiresAt,
      };

      // SPRINT 3 - Recheck membership and role at the time of writing.
      // Prevent invitations from being saved after permission is removed.
      const allowedActorRoles =
        role === 'project manager'
          ? ['owner']
          : ['owner', 'project manager'];

      const query = {
        _id: project._id,

        archived: { $ne: true },

        members: {
          $elemMatch: {
            userId: actorId,
            role: { $in: allowedActorRoles },
          },
        },

        'members.email': { $ne: email },

        // Prevent concurrent requests from creating multiple
        // active invitations for the same email address.
        inviteDetails: {
          $not: {
            $elemMatch: {
              email,
              tokenHash: {
                $exists: true,
                $nin: [null, ''],
              },
              expiresAt: { $gt: now },
            },
          },
        },
      };

      // SPRINT 3 - Project Managers cannot replace invitations
      // for roles they are not authorised to manage.
      if (req.currentMember.role === 'project manager') {
        query.$and = [
          {
            inviteDetails: {
              $not: {
                $elemMatch: {
                  email,
                  role: { $nin: MANAGEABLE_ROLES },
                },
              },
            },
          },
        ];

        query.members.$elemMatch.role = 'project manager';
      } else {
        query.members.$elemMatch.role = 'owner';
      }

      // SPRINT 3 - Atomically replace expired or legacy invitations.
      // Remove previous entries for this email and store one new token.
      // Other project members and invitations are left unchanged.
      const updatedProject = await Project.findOneAndUpdate(
        query,
        [
          {
            $set: {
              invites: {
                $setUnion: [
                  { $ifNull: ['$invites', []] },
                  { $literal: [email] },
                ],
              },

              inviteDetails: {
                $concatArrays: [
                  {
                    $filter: {
                      input: {
                        $ifNull: ['$inviteDetails', []],
                      },
                      as: 'invitation',
                      cond: {
                        $ne: [
                          '$$invitation.email',
                          { $literal: email },
                        ],
                      },
                    },
                  },
                  { $literal: [newInvitation] },
                ],
              },
            },
          },
        ],
        {
          returnDocument: 'after',
          updatePipeline: true,
        }
      );

      if (!updatedProject) {
        return sendError(
          res,
          409,
          'The project or invitation has changed. Refresh and try again.'
        );
      }

      // SPRINT 4 - Record a successfully created invitation.
      await recordMemberActivity(req);

      emailService
        .sendProjectInviteEmail({
          to: email,
          inviterName: req.user?.name || req.currentMember?.name || 'A teammate',
          projectName: updatedProject.name || req.project.name,
          role,
          projectId: String(project._id),
          token,
          expiresAt,
        })
        .catch(() => {});

      // SPRINT 3 - Do not cache responses containing invitation tokens.
      res.set('Cache-Control', 'no-store');

      // SPRINT 3 - Return the original token only to the authorised
      // inviter. MongoDB stores only its SHA-256 hash.
      res.status(201).json({
        ok: true,
        data: {
          email,
          role,
          status: 'pending',
          projectId: String(project._id),
          token,
          expiresAt,
          reissued: isReissue,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/projects/:projectId/members/invites/:email
// SPRINT 3 - Cancel a pending or expired invitation
// (Owners and permitted Project Managers).
router.delete(
  '/invites/:email',
  requirePermission('invite_members'),
  async (req, res, next) => {
    try {
      const email = normaliseEmail(req.params.email);
      const existing = (req.project.inviteDetails || []).find(
        (invitation) => invitation.email === email
      );
      const inLegacyList = (req.project.invites || []).includes(email);

      if (!existing && !inLegacyList) {
        return sendError(res, 404, 'Invitation not found.');
      }

      if (existing && !canManageRole(req.currentMember, existing.role)) {
        return sendError(
          res,
          403,
          'You do not have permission to cancel this invitation.'
        );
      }

      req.project.invites = (req.project.invites || []).filter(
        (item) => item !== email
      );

      req.project.inviteDetails = (req.project.inviteDetails || []).filter(
        (item) => item.email !== email
      );

      await req.project.save();

      // SPRINT 4 - Record the successful member management action.
      await recordMemberActivity(req);

      res.json({
        ok: true,
        data: { cancelled: true, email },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/projects/:projectId/members/:memberId/tasks
// SPRINT 3 - Protect access to member task information.
router.get(
  '/:memberId/tasks',
  requirePermission('view_members'),
  requirePermission('view_tasks'),
  async (req, res, next) => {
    try {
      const member = getMember(req.project, req.params.memberId);

      if (!member) {
        return sendError(res, 404, 'Member not found.');
      }

      const matchers = [member.userId, member.email, member.name]
        .filter(Boolean)
        .map((value) => String(value));

      if (matchers.length === 0) {
        // SPRINT 4 - Record an authorised member task view.
        await recordMemberActivity(req);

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

      // SPRINT 4 - Record an authorised member task view.
      await recordMemberActivity(req);

      res.json({ ok: true, data: tasks });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/projects/:projectId/members/:memberId
// SPRINT 3 - Protect individual Member Profiles.
router.get(
  '/:memberId',
  requirePermission('view_members'),
  async (req, res) => {
    const member = getMember(req.project, req.params.memberId);

    if (!member) {
      return sendError(res, 404, 'Member not found.');
    }

    // SPRINT 4 - Record an authorised profile view.
    await recordMemberActivity(req);

    res.set('Cache-Control', 'no-store');

    res.json({
      ok: true,
      data: formatMember(member),
    });
  }
);

// PATCH /api/projects/:projectId/members/:memberId
// SPRINT 3 - Only members with change_roles permission can change roles.
// This permission is currently exclusive to the project Owner.
router.patch(
  '/:memberId',
  requirePermission('change_roles'),
  async (req, res, next) => {
    try {
      const member = getMember(req.project, req.params.memberId);

      if (!member) {
        return sendError(res, 404, 'Member not found.');
      }

      if (member.role === 'owner') {
        return sendError(
          res,
          403,
          'The project owner role cannot be changed.'
        );
      }

      const role = String(req.body.role || '')
        .trim()
        .toLowerCase();

      if (!ROLES.includes(role)) {
        return sendError(
          res,
          400,
          'Please select a valid role.'
        );
      }

      member.role = role;

      await req.project.save();

      // SPRINT 4 - Record the successful member management action.
      await recordMemberActivity(req);

      res.json({
        ok: true,
        data: formatMember(member),
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/projects/:projectId/members/:memberId
// SPRINT 3 - Require permission to remove project members.
router.delete(
  '/:memberId',
  requirePermission('remove_members'),
  async (req, res, next) => {
    try {
      const member = getMember(req.project, req.params.memberId);

      if (!member) {
        return sendError(res, 404, 'Member not found.');
      }

      if (member.role === 'owner') {
        return sendError(
          res,
          403,
          'The project owner cannot be removed.'
        );
      }

      // SPRINT 3 - Project Managers cannot remove other Project Managers
      // or members with protected roles.
      if (!canManageRole(req.currentMember, member.role)) {
        return sendError(
          res,
          403,
          'You do not have permission to remove a member with this role.'
        );
      }

      // SPRINT 3 - Prevent members from removing themselves through
      // this endpoint. Leaving a project can be handled separately.
      if (member.email === req.currentMember.email) {
        return sendError(
          res,
          403,
          'You cannot remove yourself from this project.'
        );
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

      // SPRINT 4 - Record the successful member management action.
      await recordMemberActivity(req);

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
  }
);

// Handle unexpected errors using the team's response format.
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  console.error('Members route error:', error);

  res.status(500).json({
    ok: false,
    error: 'Something went wrong on the server.',
  });
});

module.exports = router;