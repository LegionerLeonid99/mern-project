// server/tests/prompts.test.js
// Tests for the Prompt Library: the rules in promptEntries.js and the route (with fake models, no database).
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { hasRealContext, buildPromptEntries, summarisePrompts } = require('../utils/promptEntries');
const createPromptRouter = require('../routes/promptRoutes');

// The text a new task starts with (same as CONTEXT_TEMPLATE on the client).
const TEMPLATE = '## Background\n\n## Constraints\n\n## Tried so far\n\n## Pick up\n';

// Builds a small task like the ones the Kanban board saves.
const makeTask = (id, title, fields) => ({
  _id: id,
  title,
  description: '',
  status: 'todo',
  type: 'feature',
  context: '',
  contextTool: null,
  contextUpdatedAt: null,
  createdAt: '2026-11-01T10:00:00Z',
  ...fields,
});
const makeRecord = (id, taskId, fields = {}) => ({
  _id: id,
  projectId: PROJECT_ID,
  taskId,
  authorName: 'Prompt Author',
  contextSnapshot: 'Saved background',
  prompt: 'Saved prompt',
  tool: 'ChatGPT',
  outcome: 'worked',
  note: '',
  createdAt: '2026-11-12T10:00:00Z',
  ...fields,
});

test('hasRealContext: the empty template and blank text do not count', () => {
  assert.equal(hasRealContext(TEMPLATE), false);
  assert.equal(hasRealContext(''), false);
  assert.equal(hasRealContext('   \n\n  '), false);
  assert.equal(hasRealContext(undefined), false);
});

test('hasRealContext: text under a heading counts', () => {
  assert.equal(hasRealContext('## Background\n\nAsked Claude for a sort function'), true);
  assert.equal(hasRealContext('just a plain prompt'), true);
});

test('buildPromptEntries: skips tasks without a prompt and puts the newest first', () => {
  const tasks = [
    makeTask('1', 'Old prompt', { context: 'old', contextUpdatedAt: '2026-11-02T10:00:00Z' }),
    makeTask('2', 'No prompt', { context: TEMPLATE }),
    makeTask('3', 'New prompt', { context: 'new', contextTool: 'Claude', contextUpdatedAt: '2026-11-10T10:00:00Z' }),
  ];
  const entries = buildPromptEntries(tasks);
  assert.deepEqual(entries.map((entry) => entry.title), ['New prompt', 'Old prompt']);
  assert.equal(entries[0].tool, 'Claude');
  assert.equal(entries[1].tool, null);
});

test('buildPromptEntries: saved records become cards and replace the task legacy context card', () => {
  const tasks = [
    makeTask('1', 'Recorded task', { projectId: PROJECT_ID, context: 'current task context' }),
    makeTask('2', 'Legacy task', { projectId: PROJECT_ID, context: 'legacy context' }),
  ];
  const records = [
    makeRecord('record-1', '1', { prompt: 'First saved prompt', createdAt: '2026-11-11T10:00:00Z' }),
    makeRecord('record-2', '1', { prompt: 'Second saved prompt', outcome: 'partly' }),
  ];
  const entries = buildPromptEntries(tasks, records);
  assert.deepEqual(entries.map(({ entryId, kind }) => [entryId, kind]), [
    ['record-2', 'record'],
    ['record-1', 'record'],
    ['context:2', 'context_only'],
  ]);
  assert.equal(entries.filter(({ taskId }) => taskId === '1').length, 2);
  assert.equal(entries.find(({ entryId }) => entryId === 'record-2').contextSnapshot, 'Saved background');
});

test('summarisePrompts: counts the prompts per tool and out of all tasks', () => {
  const tasks = [
    makeTask('1', 'A', { context: 'x', contextTool: 'Claude' }),
    makeTask('2', 'B', { context: 'y', contextTool: 'Claude' }),
    makeTask('3', 'C', { context: 'z' }),
    makeTask('4', 'D', { context: TEMPLATE }),
  ];
  const { stats } = summarisePrompts(tasks);
  assert.deepEqual(stats, {
    totalTasks: 4,
    withPrompts: 3,
    totalEntries: 3,
    byTool: { Claude: 2, none: 1 },
    byOutcome: { none: 3 },
  });
});

// ---- The route, with fake models ----------------------------------------------------------
const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

async function withServer(project, tasks, records, check) {
  const ProjectModel = { findById: () => ({ lean: async () => project }) };
  const TaskModel = {
    find: (query) => ({ lean: async () => tasks.filter((task) => task.projectId === query.projectId) }),
  };
  const PromptRecordModel = {
    find: (query) => ({
      lean: async () => records.filter((record) =>
        record.projectId === query.projectId && query.taskId.$in.includes(record.taskId),
      ),
    }),
  };
  const app = express();
  app.use('/api/projects/:projectId/prompts', createPromptRouter({
    ProjectModel,
    TaskModel,
    PromptRecordModel,
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await check(`http://127.0.0.1:${server.address().port}/api/projects`);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

test('route: a member gets the prompts of their project only', async () => {
  const project = { _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'demo@example.com' }] };
  const tasks = [
    makeTask('1', 'Mine', { projectId: PROJECT_ID, context: 'a prompt', contextTool: 'Cursor' }),
    makeTask('2', 'Other project', { projectId: 'bbbbbbbbbbbbbbbbbbbbbbbb', context: 'secret' }),
  ];
  const records = [makeRecord('record-1', '1', { projectId: PROJECT_ID, prompt: 'Record card' })];
  await withServer(project, tasks, records, async (base) => {
    const response = await fetch(`${base}/${PROJECT_ID}/prompts`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.projectName, 'Alpha');
    assert.deepEqual(body.data.prompts.map((p) => p.title), ['Mine']);
    assert.equal(body.data.prompts[0].prompt, 'Record card');
    assert.equal(body.data.prompts[0].kind, 'record');
  });
});

test('route: someone who is not a member gets 404', async () => {
  const project = { _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'someone@else.com' }] };
  await withServer(project, [], [], async (base) => {
    const response = await fetch(`${base}/${PROJECT_ID}/prompts`);
    assert.equal(response.status, 404);
  });
});

test('route: a bad project id gives 400', async () => {
  await withServer(null, [], [], async (base) => {
    const response = await fetch(`${base}/not-an-id/prompts`);
    assert.equal(response.status, 400);
  });
});
