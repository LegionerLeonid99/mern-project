// Defines how tasks, comments, briefings, milestones, and deliverables are stored.
const mongoose = require('mongoose');
const {
  STAGES,
  PRIORITIES,
  DELIVERABLES,
  MAX_TOOL_NAME_LENGTH,
  PROMPT_OUTCOMES,
} = require('./validation');

const taskSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    taskNumber: { type: Number, min: 1 },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: '' },
    type: { type: String, enum: ['feature', 'bug'], default: 'feature' },
    status: { type: String, enum: STAGES, default: 'todo' },
    // Archived tasks stay in the database and are hidden from the board.
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    assigneeUserId: { type: String, default: null },
    priority: { type: String, enum: PRIORITIES, default: null },
    dueDate: { type: String, default: null },
    createdDate: { type: String, required: true },
    lastDueReminderSentAt: { type: Date, default: null },
    lastDueReminderDateKey: { type: String, default: null },
    context: { type: String, default: '' },
    contextTool: { type: String, trim: true, maxlength: MAX_TOOL_NAME_LENGTH, default: null },
    contextUpdatedAt: { type: Date, default: null },
    githubIssue: {
      type: {
        _id: false,
        repo: { type: String, trim: true, default: '' },
        number: { type: Number, default: null },
        url: { type: String, trim: true, default: '' },
      },
      default: null,
    },
  },
  { timestamps: true, collection: 'tasks' },
);
taskSchema.index({ projectId: 1, status: 1 });
taskSchema.index(
  { projectId: 1, taskNumber: 1 },
  { unique: true, partialFilterExpression: { taskNumber: { $type: 'number' } } },
);

const taskCounterSchema = new mongoose.Schema(
  {
    _id: String,
    lastNumber: Number,
    backfill: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
  },
  { collection: 'kanbanTaskCounters' },
);
const TaskCounter =
  mongoose.models.KanbanTaskCounter || mongoose.model('KanbanTaskCounter', taskCounterSchema);

taskSchema.statics.ensureTaskNumbers = async function ensureTaskNumbers(projectId) {
  // Reserve the positions before writing them so concurrent readers assign the same numbers.
  for (;;) {
    const counter = await TaskCounter.findById(projectId).lean();
    if (counter?.backfill) {
      const firstNumber = counter.lastNumber - counter.backfill.length + 1;
      await this.bulkWrite(
        counter.backfill.map((_id, index) => ({
          updateOne: {
            filter: { _id, projectId, taskNumber: null },
            update: { $set: { taskNumber: firstNumber + index } },
            timestamps: false,
          },
        })),
      );
      await TaskCounter.updateOne(
        { _id: projectId, lastNumber: counter.lastNumber },
        { $unset: { backfill: 1 } },
      );
      continue;
    }
    const legacy = await this.find({ projectId, taskNumber: null })
      .sort({ createdAt: 1, _id: 1 })
      .select('_id')
      .lean();
    if (counter && !legacy.length) return;
    const backfill = legacy.map(({ _id }) => _id);
    if (counter) {
      await TaskCounter.updateOne(
        { _id: projectId, lastNumber: counter.lastNumber, backfill: { $exists: false } },
        { $inc: { lastNumber: backfill.length }, $set: { backfill } },
      );
    } else {
      const latest = await this.findOne({ projectId, taskNumber: { $type: 'number' } })
        .sort({ taskNumber: -1 })
        .select('taskNumber')
        .lean();
      try {
        await TaskCounter.create({
          _id: projectId,
          lastNumber: (latest?.taskNumber ?? 0) + backfill.length,
          ...(backfill.length && { backfill }),
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
  }
};

taskSchema.pre('save', async function assignTaskNumber() {
  if (!this.isNew) return;
  for (;;) {
    await this.constructor.ensureTaskNumbers(this.projectId);
    const counter = await TaskCounter.findOneAndUpdate(
      { _id: this.projectId, backfill: { $exists: false } },
      { $inc: { lastNumber: 1 } },
      { returnDocument: 'after' },
    );
    if (counter) {
      this.taskNumber = counter.lastNumber;
      return;
    }
  }
});

// The workspace moves demo tasks to a real project, where they need numbers in that project.
taskSchema.pre('updateMany', function resetMovedTaskNumbers() {
  const update = this.getUpdate();
  const target = update?.$set?.projectId;
  const source = this.getFilter().projectId;
  if (typeof target === 'string' && typeof source === 'string' && target !== source)
    this.setUpdate({ ...update, $unset: { ...update.$unset, taskNumber: 1 } });
});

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
    definitionOfDone: { type: String, maxlength: 1000, default: '' },
    requiresReview: { type: Boolean, default: true },
    reviewerId: { type: String, lowercase: true, default: null },
    reviewerNotes: { type: String, maxlength: 2000, default: '' },
    completedAt: { type: Date, default: null },
    completedBy: { type: String, lowercase: true, default: null },
    achievedTaskIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'KanbanTask' }],
  },
  { timestamps: true, collection: 'milestones' },
);

const taskCommentSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true },
    taskId: { type: mongoose.Schema.Types.ObjectId, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 5000 },
    mentions: [
      {
        _id: false,
        memberId: { type: String, required: true },
        name: { type: String, required: true },
        start: { type: Number, required: true },
        end: { type: Number, required: true },
      },
    ],
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'taskComments' },
);
taskCommentSchema.index({ projectId: 1, taskId: 1, createdAt: 1, _id: 1 });

const taskPromptRecordSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true },
    taskId: { type: mongoose.Schema.Types.ObjectId, required: true },
    authorId: { type: String, default: null },
    authorName: { type: String, required: true },
    briefing: { type: String, required: true, maxlength: 50000 },
    inLibrary: { type: Boolean, default: true },
    tool: { type: String, trim: true, maxlength: MAX_TOOL_NAME_LENGTH, default: null },
    outcome: { type: String, enum: PROMPT_OUTCOMES, default: null },
    note: { type: String, default: '', maxlength: 5000 },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'taskPromptRecords' },
);
taskPromptRecordSchema.index({ projectId: 1, taskId: 1, createdAt: -1, _id: -1 });
taskPromptRecordSchema.index(
  { projectId: 1, taskId: 1 },
  {
    unique: true,
    partialFilterExpression: { inLibrary: false },
  },
);

module.exports = {
  Task: mongoose.models.KanbanTask || mongoose.model('KanbanTask', taskSchema),
  TaskCounter,
  TaskComment:
    mongoose.models.KanbanTaskComment || mongoose.model('KanbanTaskComment', taskCommentSchema),
  TaskPromptRecord:
    mongoose.models.KanbanTaskPromptRecord ||
    mongoose.model('KanbanTaskPromptRecord', taskPromptRecordSchema),
  Milestone: mongoose.models.KanbanMilestone || mongoose.model('KanbanMilestone', milestoneSchema),
  Deliverable:
    mongoose.models.KanbanDeliverable || mongoose.model('KanbanDeliverable', deliverableSchema),
};
