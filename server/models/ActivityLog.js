// server/models/ActivityLog.js
// Backs the dashboard's "Recent activity" card and the #activity page —
// both were hardcoded demo data until now (see RecentActivity.jsx and
// Activity.jsx's own comments). One row per logged event: a task created,
// moved, marked done, had its description edited, or was handed off to a
// new assignee, or a project invitation accepted. Written by
// server/utils/activityLog.js from the
// task mutation routes (server/kanban/router.js, server/index.js's
// /api/tasks) and from the invitation-accept route
// (server/routes/dashboardRoutes.js).
const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    // Denormalized at write time (not looked up at read time) so a later
    // project rename doesn't rewrite history, and so the feed never needs
    // an extra join per row.
    projectName: { type: String, default: '' },
    // 'assigned': verb 'assigned', detail = the assignee's email (the user
    // the task was assigned to), actor = who assigned it.
    verb: {
      type: String,
      required: true,
      enum: [
        'created',
        'moved',
        'marked_done',
        'updated_description',
        'joined_project',
        'handed_off',
        'assigned',
      ],
    },
    targetType: { type: String, enum: ['task', 'project'], required: true },
    targetId: { type: String, default: null },
    // Task title, or the project's name for a 'joined_project' event
    // (also already in projectName above, kept here too so every verb
    // reads the same field for "the thing this happened to").
    targetTitle: { type: String, default: '' },
    // Free-text extra: the new stage label for 'moved', or the member's
    // role for 'joined_project'. Empty for verbs that don't need one.
    detail: { type: String, default: '' },
    // Who performed the action — the person who moved/created/edited the
    // task, or (for 'joined_project') the person who accepted the invite,
    // not the project owner who sent it.
    actorEmail: { type: String, required: true },
    actorName: { type: String, default: '' },
    // 'joined_project' only: the project owner who sent the invite, so the
    // feed can read "Jordan added you to X" to everyone else while the
    // accepter's own feed reads "You accepted the invitation to X".
    inviterEmail: { type: String, default: null },
    inviterName: { type: String, default: null },
  },
  { timestamps: true, collection: 'activity_log' },
);
activityLogSchema.index({ projectId: 1, createdAt: -1 });

module.exports = mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);