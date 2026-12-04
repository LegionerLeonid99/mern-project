// server/models/InvitationHistory.js
// SPRINT 6 - Invitation history (checklist item #12).
//
// Before this, an invitation's whole record disappeared the moment it left
// the pending list: accept, decline and cancel all just $pull'd the entry
// out of Project.invites/inviteDetails (see projectRoutes.js's
// /accept-invitation, invitationRoutes.js's /decline, and memberRoutes.js's
// DELETE /invites/:email). Nothing kept any trace of what happened to it.
//
// One row here per invitation once it's resolved, written by
// utils/invitationHistory.js right alongside each of those three removals
// (never instead of them — Project.inviteDetails stays the source of truth
// for what's still pending). Read by GET /api/invitations/history.
const mongoose = require('mongoose');

const invitationHistorySchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true },
    // Denormalized at write time (same reasoning as ActivityLog.projectName)
    // so a later project rename doesn't rewrite history.
    projectName: { type: String, default: '' },

    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, default: 'member' },

    invitedAt: { type: Date, required: true },
    // The inviter's userId (Project.inviteDetails.invitedBy stores the same
    // thing, not an email — see projectRoutes.js's invite-sending routes).
    // Name/email are resolved and denormalized at write time since the
    // inviter's own project membership can change or end later.
    invitedBy: { type: String, default: null },
    invitedByName: { type: String, default: '' },
    invitedByEmail: { type: String, default: '' },

    resolvedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['accepted', 'declined', 'cancelled', 'expired'],
    },
  },
  { timestamps: true, collection: 'invitation_history' },
);

// GET /api/invitations/history filters by email (received side) or by a
// set of projectIds (sent side), both sorted newest-invitedAt-first.
invitationHistorySchema.index({ email: 1, invitedAt: -1 });
invitationHistorySchema.index({ projectId: 1, invitedAt: -1 });

module.exports =
  mongoose.models.InvitationHistory ||
  mongoose.model('InvitationHistory', invitationHistorySchema);