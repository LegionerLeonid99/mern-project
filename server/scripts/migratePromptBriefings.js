/* eslint-disable no-console */
require('dotenv').config();
const mongoose = require('mongoose');
const { Task, TaskPromptRecord } = require('../kanban/models');
const { libraryRecordsOnly } = require('../kanban/promptRecordFilters');
const { hasRealBriefing } = require('../kanban/validation');

const TEMPLATE = '## Background\n\n## Constraints\n\n## Prompt Used\n\n## Tried so far\n\n## Pick up';
const IMPORTED_AUTHOR = 'Imported from task context';

function insertUnderHeading(text, heading, value) {
  if (!value?.trim()) return text;
  const lines = (text || TEMPLATE).split(/\r?\n/);
  let index = lines.findIndex((line) => line.trim() === heading);
  if (index < 0) {
    lines.push('', heading);
    index = lines.length - 1;
  }
  let end = index + 1;
  while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end += 1;
  lines.splice(end, 0, ...(end > index + 1 ? [''] : []), value.trim());
  return lines.join('\n').trim();
}

function mergeRecord(record) {
  let briefing = record.briefing || record.contextSnapshot || TEMPLATE;
  briefing = insertUnderHeading(briefing, '## Prompt Used', record.prompt);
  return briefing;
}

async function run() {
  const apply = process.argv.includes('--apply');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI);
  const [tasks, records] = await Promise.all([Task.find({}).lean(), TaskPromptRecord.collection.find(libraryRecordsOnly).toArray()]);
  const taskRecordIds = new Set(records.map((record) => String(record.taskId)));
  const create = tasks.filter((task) => !taskRecordIds.has(String(task._id)) && hasRealBriefing(task.context));
  const merge = records.filter((record) => record.prompt?.trim() || (!record.briefing && record.contextSnapshot));
  const examples = [
    ...create.slice(0, 3).map((task) => `create: ${task.title} (${task._id})`),
    ...merge.slice(0, 3).map((record) => `merge: record ${record._id}`),
  ];

  console.log(`${apply ? 'APPLY' : 'DRY RUN'} — scanned ${tasks.length} tasks / ${records.length} records`);
  console.log(`would create: ${create.length}; would merge: ${merge.length}; unchanged: ${records.length - merge.length}`);
  examples.forEach((example) => console.log(`  ${example}`));
  if (!apply) return;

  for (const task of create) {
    await TaskPromptRecord.create({
      projectId: task.projectId,
      taskId: task._id,
      authorId: null,
      authorName: IMPORTED_AUTHOR,
      briefing: task.context.trim(),
      tool: task.contextTool || null,
      outcome: null,
    });
  }
  for (const record of merge) {
    await TaskPromptRecord.collection.updateOne(
      { _id: record._id },
      { $set: { briefing: mergeRecord(record) }, $unset: { contextSnapshot: '', prompt: '' } },
    );
  }
  const affectedTaskIds = new Set([...create.map((task) => String(task._id)), ...merge.map((record) => String(record.taskId))]);
  for (const taskId of affectedTaskIds) {
    const latest = await TaskPromptRecord.findOne({ taskId, ...libraryRecordsOnly }).sort({ createdAt: -1, _id: -1 }).lean();
    if (latest) {
      await Task.updateOne({ _id: taskId }, { $set: {
        context: latest.briefing,
        contextTool: latest.tool || null,
        contextUpdatedAt: latest.updatedAt || latest.createdAt || new Date(),
      } });
    }
  }
  console.log(`changed ${create.length + merge.length} records.`);
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
