/**
 * server/models/Project.js — the Project Mongoose model (projects collection).
 * Describes what a project looks like in MongoDB: identity, archive state, list
 * order, shared last-visited time, embedded members (with roles), pending invites
 * (with the role each invitee will get), and placeholder task counts. Consumed by
 * routes/projectRoutes.js (CRUD/reorder/archive), routes/memberRoutes.js (member
 * management) and routes/dashboardRoutes.js; rules are unit-tested in
 * tests/project.test.js without a database.
 *
 * Original note (from the author): The Project model: describes what a project
 * looks like in MongoDB.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-15 (origin branch project-management, commit "feat(projects): add Project model with ordering, members, invites and task stats")
 * Contributors: Gustas Jarusevicius (6), Aiysha Asif (1) | total commits: 7
 */

const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema(
  {
    // Identity fields shown on every project card/popup. Name is mandatory and
    // length-bounded (2–60) to match the client's New-project form; the schema
    // `trim` guards also run on updates (runValidators) in projectRoutes.
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 280, default: '' },

    // Archived projects are hidden from the list but not deleted.
    // archivedAt is when it was archived (null while the project is active).
    // Archive/restore support — added by Gustas Jarusevicius, 2026-11-19
    // ("add archive page with search and restore, search all projects and tidy project code").
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },

    // Position in the list (0 is the top). Changed by dragging or by the Up / Down buttons
    // via PATCH /api/projects/reorder.
    order: { type: Number, default: 0 },

    // When someone last opened the project. It belongs to the project (not to one member),
    // so everyone in the team shares it. null means it has never been opened.
    // Added with the archive/restore feature — Gustas Jarusevicius, 2026-11-20
    // ("feat(projects): save last visited time and let projects be archived and restored").
    lastVisitedAt: { type: Date, default: null },

    // The people in the project. The creator is saved as the "owner".
    members: [
      {
        name: { type: String, required: true },
        email: { type: String, required: true, trim: true, lowercase: true },

        // Links members to users and assigned Kanban tasks (assigneeUserId matches
        // this email/username), plus optional details for the Member Profile page
        // (joinedAt / lastActivityAt drive the profile activity list).
        // userId/username/joinedAt/lastActivityAt — added by Aiysha Asif, 2026-11-19
        // ("Complete Members backend and Member Profile integration").
        userId: { type: String, default: null },

        // Optional details for the Member Profile page.
        username: { type: String, trim: true, default: '' },
        joinedAt: { type: Date, default: Date.now },
        lastActivityAt: { type: Date, default: null },

        // Role union covers the owner/admin/member trio the UI offers plus the
        // extra job titles already saved by teammates in the shared database
        // (GitLab-style roles), so loading old documents never fails validation.
        // Extended list — Gustas Jarusevicius, 2026-11-19
        // ("test(projects): check saved member roles and rewrite member tests with supertest").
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

    // Emails that have been invited but have not joined yet. Written from the
    // New-project dialog after cleanInviteEmails() sanitisation.
    // Invites — Gustas Jarusevicius, 2026-11-19 ("feat(projects): invite teammates by email and list projects by member").
    invites: [{ type: String, trim: true, lowercase: true }],

    // Store the selected role for each invitation (so an invitee joins with the
    // role the owner picked, not plain "member"). invitedAt orders the pending list.
    // inviteDetails — added by Aiysha Asif, 2026-11-19 ("Complete Members backend and Member Profile integration").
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

        // Email reminder deduplication timestamp.
        lastReminderSentAt: {
          type: Date,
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

    // Optional GitHub repository metadata when the board was created by importing GitHub issues.
    githubRepo: {
      type: {
        _id: false,
        fullName: { type: String, trim: true, default: '' },
        htmlUrl: { type: String, trim: true, default: '' },
        importedAt: { type: Date, default: null },
      },
      default: null,
    },
  },
  { timestamps: true } // adds createdAt and updatedAt for us
);

// Every query looks for projects by member email (and archived / order),
// so this index makes those lookups quick.
// Compound index — added by Gustas Jarusevicius, 2026-11-16
// ("feat(projects): add database index, project search, and reorder endpoint").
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
// Methods archive()/restore() — added by Gustas Jarusevicius, 2026-11-20
// ("feat(projects): save last visited time and let projects be archived and restored").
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