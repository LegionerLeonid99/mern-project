const mongoose = require('mongoose');
const { STAGES, DELIVERABLES } = require('./validation');

const taskSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: '' },
    type: { type: String, enum: ['feature', 'bug'], default: 'feature' },
    status: { type: String, enum: STAGES, default: 'todo' },
    assigneeUserId: { type: String, default: null },
    dueDate: { type: String, default: null },
    createdDate: { type: String, required: true },
    context: { type: String, default: '' },
    contextTool: { type: String, default: null },
    contextUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'kanban_tasks' },
);
taskSchema.index({ projectId: 1, status: 1 });

const deliverableSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true },
    type: { type: String, enum: DELIVERABLES, required: true },
    links: [{ title: { type: String, required: true }, url: { type: String, required: true } }],
  },
  { timestamps: true, collection: 'kanban_deliverables' },
);
deliverableSchema.index({ projectId: 1, type: 1 }, { unique: true });

module.exports = {
  Task: mongoose.models.KanbanTask || mongoose.model('KanbanTask', taskSchema),
  Deliverable:
    mongoose.models.KanbanDeliverable || mongoose.model('KanbanDeliverable', deliverableSchema),
};
