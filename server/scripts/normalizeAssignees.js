const path = require('node:path');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const Project = require('../models/Project');
const { Task } = require('../kanban/models');

const apply = process.argv.includes('--apply');
const EXAMPLE_LIMIT = 5;

function canonicalEmail(project, value) {
  const target = String(value).trim();
  const targetLower = target.toLowerCase();
  const member = (project?.members || []).find((item) =>
    (item.userId && String(item.userId) === target) ||
    (item.email && item.email.trim().toLowerCase() === targetLower),
  );
  return member?.email ? member.email.trim().toLowerCase() : '';
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required in server/.env.');
  await mongoose.connect(process.env.MONGO_URI);

  const projects = await Project.find({}).select('_id members.userId members.email').lean();
  const projectById = new Map(projects.map((project) => [String(project._id), project]));
  const tasks = await Task.find({ assigneeUserId: { $nin: [null, ''] } })
    .select('_id projectId title assigneeUserId')
    .lean();

  let wouldChange = 0;
  let changed = 0;
  let unmatched = 0;
  const examples = [];

  for (const task of tasks) {
    const current = String(task.assigneeUserId);
    const next = canonicalEmail(projectById.get(String(task.projectId)), current);
    if (!next) {
      unmatched += 1;
      continue;
    }
    if (next === current) continue;

    wouldChange += 1;
    if (examples.length < EXAMPLE_LIMIT) {
      examples.push({
        taskId: String(task._id),
        title: task.title,
        from: current,
        to: next,
      });
    }
    if (apply) {
      const result = await Task.updateOne(
        { _id: task._id, projectId: task.projectId, assigneeUserId: current },
        { $set: { assigneeUserId: next } },
      );
      changed += result.modifiedCount;
    }
  }

  console.log(`Mode: ${apply ? 'APPLY' : 'DRY RUN'}`);
  console.log(`Scanned: ${tasks.length}`);
  console.log(`${apply ? 'Changed' : 'Would change'}: ${apply ? changed : wouldChange}`);
  console.log(`Unmatched: ${unmatched}`);
  if (examples.length) {
    console.log('Examples:');
    for (const example of examples) {
      console.log(`- ${example.taskId} | ${example.title} | ${example.from} -> ${example.to}`);
    }
  }
  if (!apply) console.log('No data was written. Run again with --apply to apply these changes.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
