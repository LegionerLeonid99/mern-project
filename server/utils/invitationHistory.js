// server/utils/invitationHistory.js
// SPRINT 6 - Writes one InvitationHistory row whenever an invitation leaves
// Project.inviteDetails for good (accepted, declined or cancelled) — see
// models/InvitationHistory.js for why this exists. Called from the three
// places that remove an invitation: projectRoutes.js's /accept-invitation,
// invitationRoutes.js's /decline, and memberRoutes.js's DELETE
// /invites/:email (cancel).
//
// Best-effort and never thrown: the accept/decline/cancel action itself has
// already happened (or is about to) regardless of whether this write
// succeeds, so a history-logging failure must never surface as a failed
// accept/decline/cancel to the user.
const InvitationHistory = require('../models/InvitationHistory');

/**
 * @param {object} project - the Project document the invitation belonged to
 *   (used for projectId/projectName and to resolve the inviter's name).
 * @param {object} invitation - the inviteDetails entry being resolved
 *   (needs email, role, invitedAt, invitedBy).
 * @param {'accepted'|'declined'|'cancelled'|'expired'} status
 */
async function recordInvitationHistory({ project, invitation, status }) {
  if (!project || !invitation) return;

  try {
    const inviter = invitation.invitedBy
      ? (project.members || []).find(
          (member) => member.userId && String(member.userId) === String(invitation.invitedBy),
        )
      : null;

    await InvitationHistory.create({
      projectId: String(project._id),
      projectName: project.name,
      email: invitation.email,
      role: invitation.role,
      invitedAt: invitation.invitedAt,
      invitedBy: invitation.invitedBy || null,
      invitedByName: inviter?.name || '',
      invitedByEmail: inviter?.email || '',
      resolvedAt: new Date(),
      status,
    });
  } catch (error) {
    console.error('Could not record invitation history:', error.message);
  }
}

module.exports = { recordInvitationHistory };