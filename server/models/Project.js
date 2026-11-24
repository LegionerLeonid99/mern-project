// server/models/Project.js
// The Project model: describes what a project looks like in MongoDB.

const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 280, default: '' },

    // Archived projects are hidden from the list but not deleted.
    // archivedAt is when it was archived (null while the project is active).
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },

    // Position in the list (0 is the top). Changed by dragging or by the Up / Down buttons.
    order: { type: Number, default: 0 },

    // When someone last opened the project. It belongs to the project (not to one member),
    // so everyone in the team shares it. null means it has never been opened.
    lastVisitedAt: { type: Date, default: null },

    // The people in the project. The creator is saved as the "owner".
    members: [
      {
        name: { type: String, required: true },
        email: { type: String, required: true, trim: true, lowercase: true },

        // Links members to users and assigned Kanban tasks.
        userId: { type: String, default: null },

        // Optional details for the Member Profile page.
        username: { type: String, trim: true, default: '' },
        joinedAt: { type: Date, default: Date.now },
        lastActivityAt: { type: Date, default: null },

        role: {
          type: String,
          enum: [
            'owner',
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
          ],
          default: 'member',
        },
        _id: false,
      },
    ],

    // Emails that have been invited but have not joined yet.
    invites: [{ type: String, trim: true, lowercase: true }],

    // Store the selected role for each invitation.
    inviteDetails: [
      {
        email: { type: String, required: true, trim: true, lowercase: true },
        role: {
          type: String,
          enum: [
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
          ],
          default: 'member',
        },
        invitedAt: { type: Date, default: Date.now },

        // SPRINT 3 - Secure invitation token storage.
        // Store only the SHA-256 hash, never the original token.
        tokenHash: {
          type: String,
          default: null,
          select: false,
        },

        // SPRINT 3 - Invitations become invalid after this date.
        expiresAt: {
          type: Date,
          default: null,
        },

        // SPRINT 3 - Record the authenticated user who sent the invitation.
        // Supports invitation accountability and future audit logging.
        invitedBy: {
          type: String,
          default: null,
        },

        _id: false,
      },
    ],

    // PLACEHOLDER task numbers. The Kanban board has its own Task model, so until
    // that exists these stay as plain numbers (you can edit them in Compass to test).
    tasksTotal: { type: Number, default: 0, min: 0 },
    tasksDone: { type: Number, default: 0, min: 0 },
    tasksOverdue: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true } // adds createdAt and updatedAt for us
);

// Every query looks for projects by member email (and archived / order),
// so this index makes those lookups quick.
projectSchema.index({ 'members.email': 1, archived: 1, order: 1 });

// SPRINT 3 - Support efficient membership lookups using authenticated user IDs.
projectSchema.index({ 'members.userId': 1 });

// SPRINT 3 - Support efficient secure invitation lookups.
projectSchema.index(
  { 'inviteDetails.tokenHash': 1 },
  { sparse: true }
);

// The placeholder task numbers saved on the project itself (used until a Task model exists).
projectSchema.methods.getPlaceholderCounts = function () {
  return { total: this.tasksTotal, done: this.tasksDone, overdue: this.tasksOverdue };
};

// Works out the three numbers shown in the popup from { total, done, overdue }.
projectSchema.methods.getTaskStats = function (counts = this.getPlaceholderCounts()) {
  const onTrack = counts.total - counts.done - counts.overdue;
  return {
    total: counts.total,
    onTrack: Math.max(onTrack, 0),
    overdue: counts.overdue,
  };
};

// Archives the project and remembers when. Archiving twice keeps the first date.
projectSchema.methods.archive = function () {
  if (this.archived) return;
  this.archived = true;
  this.archivedAt = new Date();
};

// Brings an archived project back. It goes to the given place in the list (the bottom).
// A project that is not archived is left alone, so it cannot be moved by mistake.
projectSchema.methods.restore = function (order) {
  if (!this.archived) return;
  this.archived = false;
  this.archivedAt = null;
  this.order = order;
};

// The delete rule: all tasks finished OR no other team members.
projectSchema.methods.canBeDeleted = function (counts = this.getPlaceholderCounts()) {
  const allTasksDone = counts.done >= counts.total;
  const onlyOneMember = this.members.length <= 1;
  return allTasksDone || onlyOneMember;
};

module.exports = mongoose.model('Project', projectSchema);