const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { buildPromptEntries, summarisePrompts } = require('../utils/promptEntries');
const createPromptRouter = require('../routes/promptRoutes');

const PROJECT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const makeTask = (id, fields = {}) => ({ _id: id, projectId: PROJECT_ID, title: `Task ${id}`, description: '', status: 'todo', type: 'feature', ...fields });
const makeRecord = (id, taskId, fields = {}) => ({ _id: id, projectId: PROJECT_ID, taskId, authorName: 'Author', briefing: 'Saved briefing', tool: 'ChatGPT', outcome: 'worked', createdAt: '2026-11-12T10:00:00Z', ...fields });

test('buildPromptEntries uses records only and puts newest first', () => {
  const tasks = [makeTask('1', { context: 'legacy only' }), makeTask('2')];
  const records = [makeRecord('old', '1', { createdAt: '2026-11-01T10:00:00Z' }), makeRecord('new', '1', { briefing: 'Newest', note: 'Useful result', createdAt: '2026-11-20T10:00:00Z' })];
  const entries = buildPromptEntries(tasks, records);
  assert.deepEqual(entries.map(({ entryId }) => entryId), ['new', 'old']);
  assert.equal(entries[0].briefing, 'Newest');
  assert.equal(entries[0].contextSnapshot, 'Newest');
  assert.equal(entries[0].note, 'Useful result');
});

test('summarisePrompts counts record tools and outcomes', () => {
  const tasks = [makeTask('1'), makeTask('2'), makeTask('3', { context: 'legacy ignored' })];
  const records = [makeRecord('a', '1'), makeRecord('b', '2', { tool: null, outcome: null })];
  assert.deepEqual(summarisePrompts(tasks, records).stats, { totalTasks: 3, withPrompts: 2, totalEntries: 2, byTool: { ChatGPT: 1, none: 1 }, byOutcome: { worked: 1, none: 1 } });
});

async function withServer(project, tasks, records, check) {
  const ProjectModel = { findById: () => ({ lean: async () => project }) };
  const TaskModel = { find: (query) => ({ lean: async () => tasks.filter((task) => task.projectId === query.projectId) }) };
  const PromptRecordModel = { find: (query) => ({ lean: async () => records.filter((record) =>
    record.projectId === query.projectId && query.taskId.$in.includes(record.taskId) &&
    (!query.inLibrary || record.inLibrary !== query.inLibrary.$ne),
  ) }) };
  const app = express();
  app.use('/api/projects/:projectId/prompts', createPromptRouter({ ProjectModel, TaskModel, PromptRecordModel }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try { await check(`http://127.0.0.1:${server.address().port}/api/projects`); }
  finally { await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); }
}

test('route returns member records and refuses a non-member', async () => {
  const tasks = [makeTask('1')];
  const records = [
    makeRecord('record-1', '1', { briefing: 'Route briefing' }),
    makeRecord('current', '1', { briefing: 'Current task briefing', inLibrary: false }),
  ];
  await withServer({ _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'demo@example.com' }] }, tasks, records, async (base) => {
    const response = await fetch(`${base}/${PROJECT_ID}/prompts`); const body = await response.json();
    assert.equal(response.status, 200); assert.equal(body.data.prompts[0].briefing, 'Route briefing');
    assert.equal(body.data.prompts.length, 1);
  });
  await withServer({ _id: PROJECT_ID, name: 'Alpha', members: [{ email: 'other@example.com' }] }, tasks, records, async (base) => {
    assert.equal((await fetch(`${base}/${PROJECT_ID}/prompts`)).status, 404);
  });
});
