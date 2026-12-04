// server/routes/invitationRoutes.js
// SPRINT 3 - Secure invitation management.
//
// This file:
// - Retrieves sent invitations.
// - Automatically retrieves received invitations.
// - Securely previews private invitation links.
// - Allows recipients to decline invitations.
// - Checks authentication, recipient email and expiry.
// - Prevents sensitive invitation tokens from being exposed.

const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const InvitationHistory = require('../models/InvitationHistory');

const { requireAuth } = require('../middleware/auth');
const { hasPermission } = require('../middleware/projectPermissions');

const {
  hashInvitationToken,
  isValidInvitationToken,
  isInvitationExpired,
} = require('../utils/invitationTokens');
const { recordInvitationHistory } = require('../utils/invitationHistory');

const router = express.Router();

// SPRINT 3 - Roles that can be assigned through invitations.
const INVITATION_ROLES = [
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

// SPRINT 3 - All invitation endpoints require authentication.
router.use(requireAuth);

// SPRINT 3 - Prevent invitation responses from being cached.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// SPRINT 3 - Retrieve invitations sent within projects
// the authenticated user has permission to manage.
// GET /api/invitations/sent
router.get('/sent', async (req, res, next) => {
  try {
    const actorId = String(req.user._id);

    // SPRINT 3 FIX - Use aggregation to avoid automatic
    // Mongoose projections and nested path collisions.
    const projects = await Project.aggregate([
      {
        $match: {
          'members.userId': actorId,
          archived: { $ne: true },
        },
      },
      {
        $project: {
          name: 1,
          members: 1,
          'inviteDetails.email': 1,
          'inviteDetails.role': 1,
          'inviteDetails.invitedAt': 1,
          'inviteDetails.expiresAt': 1,
        },
      },
    ]);

    const invitations = [];

    projects.forEach((project) => {
      const currentMember = (project.members || []).find(
        (member) => String(member.userId) === actorId
      );

      // Only authorised project members can view
      // invitations sent within the project.
      if (
        !currentMember ||
        !hasPermission(currentMember.role, 'invite_members')
      ) {
        return;
      }

      (project.inviteDetails || []).forEach((invitation) => {
        invitations.push({
          id: `${project._id}:${invitation.email}`,
          projectId: String(project._id),
          projectName: project.name,
          email: invitation.email,
          role: invitation.role,
          invitedAt: invitation.invitedAt,
          expiresAt: invitation.expiresAt || null,
          status: isInvitationExpired(invitation.expiresAt)
            ? 'expired'
            : 'pending',
        });
      });
    });

    // Display the newest invitations first.
    invitations.sort(
      (a, b) =>
        new Date(b.invitedAt || 0) -
        new Date(a.invitedAt || 0)
    );

    res.json({
      ok: true,
      data: invitations,
    });
  } catch (error) {
    next(error);
  }
});

// SPRINT 3 - Automatically retrieve received invitations.
// GET /api/invitations/received
//
// Registered users can view their pending invitations
// without manually entering a private invitation link.
//
// Only invitations belonging to the authenticated
// account's email address are returned.
router.get('/received', async (req, res, next) => {
  try {
    const actorId = String(req.user._id);
    const email = req.user.email.trim().toLowerCase();
    const now = new Date();

    // Find active projects containing a valid invitation
    // for the authenticated user.
    const projects = await Project.aggregate([
      {
        $match: {
          archived: { $ne: true },

          // Exclude projects the user has already joined.
          'members.userId': { $ne: actorId },
          'members.email': { $ne: email },

          // All conditions must belong to the same invitation.
          inviteDetails: {
            $elemMatch: {
              email,
              expiresAt: { $gt: now },
              role: { $in: INVITATION_ROLES },
              tokenHash: {
                $exists: true,
                $nin: [null, ''],
              },
            },
          },
        },
      },
      {
        $project: {
          name: 1,
          description: 1,
          members: 1,

          // Only retrieve valid invitations belonging
          // to the currently authenticated recipient.
          invitations: {
            $filter: {
              input: {
                $ifNull: ['$inviteDetails', []],
              },
              as: 'invite',
              cond: {
                $and: [
                  {
                    $eq: ['$$invite.email', email],
                  },
                  {
                    $gt: ['$$invite.expiresAt', now],
                  },
                  {
                    $in: [
                      '$$invite.role',
                      INVITATION_ROLES,
                    ],
                  },
                  {
                    $ne: [
                      {
                        $ifNull: [
                          '$$invite.tokenHash',
                          '',
                        ],
                      },
                      '',
                    ],
                  },
                ],
              },
            },
          },
        },
      },

      // SPRINT 3 - Never expose invitation token hashes.
      {
        $unset: 'invitations.tokenHash',
      },
    ]);

    const invitations = [];

    // Convert database records into safe information
    // for the frontend Invitations page.
    projects.forEach((project) => {
      const members = project.members || [];

      (project.invitations || []).forEach((invitation) => {
        // Identify the member who originally sent
        // the invitation.
        const inviter = invitation.invitedBy
          ? members.find(
              (member) =>
                String(member.userId) ===
                String(invitation.invitedBy)
            )
          : null;

        // Return only the information needed to display
        // the invitation and preview the project.
        invitations.push({
          id: `${project._id}:${invitation.email}`,
          projectId: String(project._id),
          projectName: project.name,

          description: project.description || '',
          projectDescription: project.description || '',

          email: invitation.email,
          role: invitation.role,

          invitedAt: invitation.invitedAt,
          expiresAt: invitation.expiresAt,

          invitedBy: inviter?.name || 'Project team',
          inviterName: inviter?.name || 'Project team',
          inviterRole: inviter?.role || null,

          memberCount: members.length,
          teamSize: members.length,

          status: 'pending',
        });
      });
    });

    // Display the newest received invitations first.
    invitations.sort(
      (a, b) =>
        new Date(b.invitedAt || 0) -
        new Date(a.invitedAt || 0)
    );

    res.json({
      ok: true,
      data: invitations,
    });
  } catch (error) {
    next(error);
  }
});

// SPRINT 6 - Invitation history (checklist #12): what happened to
// invitations that are no longer pending, with a date-range filter on when
// they were originally sent.
// GET /api/invitations/history?direction=all|received|sent&from=&to=
//
// direction 'received' = invitations that were sent TO this account's
// email; 'sent' = invitations sent FROM any project this account currently
// has invite_members permission in (same scoping GET /sent above already
// uses) — not just ones this exact account sent, matching how /sent
// already shows every invite in a project you can manage, not only your
// own. 'all' (default) is both, de-duplicated.
router.get('/history', async (req, res, next) => {
  try {
    const email = req.user.email.trim().toLowerCase();
    const actorId = String(req.user._id);

    const direction = ['received', 'sent'].includes(req.query.direction)
      ? req.query.direction
      : 'all';

    // invitedAt range filter — same field the Sent/Received tabs already
    // sort by, so "last 30 days" here means the same thing it would on
    // those tabs. 'to' is inclusive through the end of that calendar day.
    const invitedAtFilter = {};
    const fromDate = req.query.from ? new Date(req.query.from) : null;
    if (fromDate && !Number.isNaN(fromDate.getTime())) {
      invitedAtFilter.$gte = fromDate;
    }
    const toDate = req.query.to ? new Date(req.query.to) : null;
    if (toDate && !Number.isNaN(toDate.getTime())) {
      const endOfDay = new Date(toDate);
      endOfDay.setHours(23, 59, 59, 999);
      invitedAtFilter.$lte = endOfDay;
    }

    const queries = [];

    if (direction === 'received' || direction === 'all') {
      const query = { email };
      if (Object.keys(invitedAtFilter).length) query.invitedAt = invitedAtFilter;
      queries.push(InvitationHistory.find(query).lean());
    }

    if (direction === 'sent' || direction === 'all') {
      // Same permission scoping as GET /sent: every project where this
      // account currently has invite_members, not just projects it owns.
      const projects = await Project.find(
        { 'members.userId': actorId },
        '_id members',
      ).lean();

      const managedProjectIds = projects
        .filter((project) => {
          const member = (project.members || []).find(
            (item) => String(item.userId) === actorId,
          );
          return member && hasPermission(member.role, 'invite_members');
        })
        .map((project) => String(project._id));

      if (managedProjectIds.length) {
        const query = { projectId: { $in: managedProjectIds } };
        if (Object.keys(invitedAtFilter).length) query.invitedAt = invitedAtFilter;
        queries.push(InvitationHistory.find(query).lean());
      }
    }

    const rows = (await Promise.all(queries)).flat();

    // 'all' can double-count a project you invited yourself into (rare,
    // but possible) — de-dupe by _id rather than assume it can't happen.
    const seen = new Set();
    const invitations = rows
      .filter((row) => {
        const id = String(row._id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((row) => ({
        id: String(row._id),
        projectId: row.projectId,
        projectName: row.projectName,
        email: row.email,
        role: row.role,
        invitedAt: row.invitedAt,
        invitedBy: row.invitedByName || row.invitedByEmail || 'Project team',
        resolvedAt: row.resolvedAt,
        status: row.status,
        // Which tab this row would have belonged to while it was pending —
        // drives the "You joined as..." vs "Invited by..." line client-side.
        direction: row.email === email ? 'received' : 'sent',
      }));

    invitations.sort(
      (a, b) => new Date(b.invitedAt || 0) - new Date(a.invitedAt || 0),
    );

    res.json({ ok: true, data: invitations });
  } catch (error) {
    next(error);
  }
});

// SPRINT 3 - Securely preview an invitation.
// POST /api/invitations/:projectId/preview
//
// Private invitation links remain available as an
// alternative to the automatic received invitations.
router.post('/:projectId/preview', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { token } = req.body || {};

    // Validate the project ID.
    if (!mongoose.isValidObjectId(projectId)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid project ID.',
      });
    }

    // Validate the private invitation token.
    if (!isValidInvitationToken(token)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid invitation token.',
      });
    }

    const actorId = String(req.user._id);
    const email = req.user.email.trim().toLowerCase();
    const tokenHash = hashInvitationToken(token);
    const now = new Date();

    // SPRINT 3 FIX - Use aggregation instead of
    // conflicting Mongoose select() projections.
    // Validate email, token, role and expiry together.
    const projects = await Project.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(projectId),
          archived: { $ne: true },
          inviteDetails: {
            $elemMatch: {
              email,
              tokenHash,
              expiresAt: { $gt: now },
              role: { $in: INVITATION_ROLES },
            },
          },
        },
      },
      {
        $project: {
          name: 1,
          description: 1,
          members: 1,
          invitation: {
            $arrayElemAt: [
              {
                $filter: {
                  input: {
                    $ifNull: ['$inviteDetails', []],
                  },
                  as: 'invite',
                  cond: {
                    $and: [
                      {
                        $eq: ['$$invite.email', email],
                      },
                      {
                        $eq: [
                          '$$invite.tokenHash',
                          tokenHash,
                        ],
                      },
                      {
                        $gt: ['$$invite.expiresAt', now],
                      },
                      {
                        $in: [
                          '$$invite.role',
                          INVITATION_ROLES,
                        ],
                      },
                    ],
                  },
                },
              },
              0,
            ],
          },
        },
      },
      {
        $unset: 'invitation.tokenHash',
      },
    ]);

    const project = projects[0];

    // Reject invalid, expired or unauthorised invitations.
    if (!project || !project.invitation) {
      return res.status(400).json({
        ok: false,
        error:
          'This invitation is invalid, expired or does not belong to your account.',
      });
    }

    const invitation = project.invitation;
    const members = project.members || [];

    // SPRINT 3 - Prevent duplicate membership.
    const alreadyMember = members.some(
      (member) =>
        String(member.userId) === actorId ||
        member.email === email
    );

    if (alreadyMember) {
      return res.status(409).json({
        ok: false,
        error: 'You are already a member of this project.',
      });
    }

    // SPRINT 3 - Identify the original inviter.
    const inviter = invitation.invitedBy
      ? members.find(
          (member) =>
            String(member.userId) ===
            String(invitation.invitedBy)
        )
      : null;

    // SPRINT 3 - Return safe preview information only.
    // Never expose tokens, hashes or the full member list.
    res.json({
      ok: true,
      data: {
        id: `${project._id}:${invitation.email}`,
        projectId: String(project._id),
        projectName: project.name,
        description: project.description || '',
        projectDescription: project.description || '',
        email: invitation.email,
        role: invitation.role,
        invitedAt: invitation.invitedAt,
        expiresAt: invitation.expiresAt,
        invitedBy: inviter?.name || 'Project team',
        inviterName: inviter?.name || 'Project team',
        inviterRole: inviter?.role || null,
        memberCount: members.length,
        teamSize: members.length,
        status: 'pending',
      },
    });
  } catch (error) {
    next(error);
  }
});

// SPRINT 3 - Securely decline an invitation.
// POST /api/invitations/:projectId/decline
//
// Supports two methods:
// - Declining directly from the received invitations inbox.
// - Declining through a valid private invitation link.
//
// Both methods require an authenticated account
// matching the original recipient's email address.
router.post('/:projectId/decline', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { token, source } = req.body || {};

    // Validate the project ID.
    if (!mongoose.isValidObjectId(projectId)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid project ID.',
      });
    }

    // Determine whether the request came from the inbox
    // or from a private invitation link.
    const fromInbox =
      source === 'inbox' && token === undefined;

    // Private-link requests still require a valid token.
    if (!fromInbox && !isValidInvitationToken(token)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid invitation token.',
      });
    }

    const email = req.user.email.trim().toLowerCase();
    const actorId = String(req.user._id);

    // SPRINT 3 - Validate the recipient, assigned role
    // and expiry date before declining the invitation.
    const invitationMatch = {
      email,
      expiresAt: { $gt: new Date() },
      role: { $in: INVITATION_ROLES },

      // Inbox requests use the authenticated email.
      // Private-link requests must also match the token.
      tokenHash: fromInbox
        ? {
            $exists: true,
            $nin: [null, ''],
          }
        : hashInvitationToken(token),
    };

    // SPRINT 6 - Fetched (not just matched) before the pull below so there's
    // a snapshot of the invitation to write to history (checklist #12) once
    // it's gone from inviteDetails. select('+...') re-includes invitedBy's
    // sibling tokenHash field is NOT needed here, only invitedBy/role/invitedAt.
    const matchedProject = await Project.findOne({
      _id: projectId,
      archived: { $ne: true },

      // Do not decline invitations for projects
      // the authenticated user has already joined.
      'members.userId': { $ne: actorId },
      'members.email': { $ne: email },

      inviteDetails: {
        $elemMatch: invitationMatch,
      },
    });

    const invitationSnapshot = matchedProject?.inviteDetails.find(
      (item) => item.email === email,
    );

    // SPRINT 3 - Atomically consume the invitation.
    //
    // Remove the invitation from both the legacy invites
    // array and the secure invitation details array.
    const result = await Project.updateOne(
      {
        _id: projectId,
        archived: { $ne: true },

        // Do not decline invitations for projects
        // the authenticated user has already joined.
        'members.userId': { $ne: actorId },
        'members.email': { $ne: email },

        inviteDetails: {
          $elemMatch: invitationMatch,
        },
      },
      {
        $pull: {
          invites: email,
          inviteDetails: { email },
        },
      }
    );

    // Reject invitations that no longer exist,
    // have expired or belong to another account.
    if (result.modifiedCount === 0) {
      return res.status(400).json({
        ok: false,
        error:
          'This invitation is invalid, expired or does not belong to your account.',
      });
    }

    // SPRINT 6 - Keep a history row now that this invitation is leaving
    // inviteDetails for good (checklist #12).
    if (matchedProject && invitationSnapshot) {
      recordInvitationHistory({
        project: matchedProject,
        invitation: invitationSnapshot,
        status: 'declined',
      });
    }

    // Confirm that the invitation was declined.
    res.json({
      ok: true,
      data: {
        projectId,
        status: 'declined',
        message: 'Invitation declined successfully.',
      },
    });
  } catch (error) {
    next(error);
  }
});

// SPRINT 3 - Consistent invitation error handling.
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  // Avoid logging sensitive invitation information.
  console.error(
    'Invitation route error:',
    error.name,
    error.code || ''
  );

  res.status(500).json({
    ok: false,
    error: 'Something went wrong on the server.',
  });
});

module.exports = router;