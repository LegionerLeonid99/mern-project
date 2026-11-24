/**
 * server/kanban/models.js
 * Mongoose schemas and models for Kanban tasks and deliverables.
 * Task: project-scoped work items with stage, type, assignee, due date, AI context fields.
 * Deliverable: project-scoped link groups (presentation, demo, report, documentation) with unique (projectId, type).
 * Both use timestamps (createdAt/updatedAt) and are exported as KanbanTask / KanbanDeliverable models.
 *
 * Schema shapes:
 * - Task: projectId (String, req, indexed), title (String, req, max 200), description (String),
 *   type (enum: feature|bug), status (enum: STAGES), assigneeUserId (String), dueDate (String YYYY-MM-DD),
 *   createdDate (String YYYY-MM-DD, req), context (String), contextTool (enum: TOOLS), contextUpdatedAt (Date).
 *   Compound index on (projectId, status) for column queries.
 * - Deliverable: projectId (String, req), type (enum: DELIVERABLES, req),
 *   links[{title,url}] (both Strings, req). Unique compound index on (projectId, type).
 *
 * Exports: { Task, Deliverable } — reuses existing model if already compiled (hot-reload safe).
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-16 (origin branch S1-Backup-Kanban-Fontaine, commit "feat: add prototype Kanban as a starting point for further development")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 3 commits
 */
const mongoose = require('mongoose');
const { STAGES, DELIVERABLES } = require('./validation');

const taskSchema = new mongoose.Schema(
  {
    // Project this task belongs to — required, indexed for project-scoped queries.
    projectId: { type: String, required: true, index: true },
    // Task title — required, max 200 chars.
    title: { type: String, required: true, maxlength: 200 },
    // Free-text description — optional, defaults to empty.
    description: { type: String, default: '' },
    // Work type — 'feature' or 'bug', defaults to 'feature'.
    type: { type: String, enum: ['feature', 'bug'], default: 'feature' },
    // Kanban stage — one of STAGES (todo, in-progress, review, done), defaults to 'todo'.
    status: { type: String, enum: STAGES, default: 'todo' },
    // Archived tasks stay in the database and are hidden from the board.
    archived: { type: Boolean, default: false },
    // Assignee user ID (email) — optional, nullable.
    assigneeUserId: { type: String, default: null },
    // Due date as YYYY-MM-DD string — optional, nullable.
    dueDate: { type: String, default: null },
    // Creation date as YYYY-MM-DD string — required, set on create.
    createdDate: { type: String, required: true },
    // AI context notes — optional, stores prompt/result text.
    context: { type: String, default: '' },
    // AI tool used — one of TOOLS, optional.
    contextTool: { type: String, default: null },
    // Timestamp when context/contextTool last changed — set by router on context updates.
    contextUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'tasks' },
);
// Compound index for efficient column loading: tasks by project + status.
taskSchema.index({ projectId: 1, status: 1 });

const deliverableSchema = new mongoose.Schema(
  {
    // Project this deliverable group belongs to.
    projectId: { type: String, required: true },
    // Deliverable type — one of DELIVERABLES (presentation, demo, report, documentation).
    type: { type: String, enum: DELIVERABLES, required: true },
    // Array of link objects { title, url } — both required, validated by router.
    links: [{ title: { type: String, required: true }, url: { type: String, required: true } }],
  },
  { timestamps: true, collection: 'deliverables' },
);
// Unique index ensures one deliverable group per type per project.
deliverableSchema.index({ projectId: 1, type: 1 }, { unique: true });

const milestoneSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    targetDate: { type: String, default: null },
    status: { type: String, enum: ['incomplete', 'complete'], default: 'incomplete' },
  },
  { timestamps: true, collection: 'milestones' },
);

module.exports = {
  // Reuse existing model if already compiled (supports hot-reload / test doubles).
  Task: mongoose.models.KanbanTask || mongoose.model('KanbanTask', taskSchema),
  Milestone: mongoose.models.KanbanMilestone || mongoose.model('KanbanMilestone', milestoneSchema),
  Deliverable:
    mongoose.models.KanbanDeliverable || mongoose.model('KanbanDeliverable', deliverableSchema),
};
