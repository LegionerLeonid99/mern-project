const mongoose = require('mongoose');
const { STAGES, DELIVERABLES } = require('./validation');

const taskSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: '' },
    type: { type: String, enum: ['feature', 'bug'], default: 'feature' },
    status: { type: String, enum: STAGES, default: 'todo' },
    // Archived tasks stay in the database and are hidden from the board.
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    assigneeUserId: { type: String, default: null },
    dueDate: { type: String, default: null },
    createdDate: { type: String, required: true },
    context: { type: String, default: '' },
    contextTool: { type: String, default: null },
    contextUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'tasks' },
);
taskSchema.index({ projectId: 1, status: 1 });

const deliverableSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true },
    type: { type: String, enum: DELIVERABLES, required: true },
    links: [{ title: { type: String, required: true }, url: { type: String, required: true } }],
  },
  { timestamps: true, collection: 'deliverables' },
);
deliverableSchema.index({ projectId: 1, type: 1 }, { unique: true });

const milestoneSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 10000 },
    targetDate: { type: String, default: null },
    status: { type: String, enum: ['incomplete', 'complete'], default: 'incomplete' },
    taskIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'KanbanTask' }],
  },
  { timestamps: true, collection: 'milestones' },
);

module.exports = {
  Task: mongoose.models.KanbanTask || mongoose.model('KanbanTask', taskSchema),
  Milestone: mongoose.models.KanbanMilestone || mongoose.model('KanbanMilestone', milestoneSchema),
  Deliverable:
    mongoose.models.KanbanDeliverable || mongoose.model('KanbanDeliverable', deliverableSchema),
};
