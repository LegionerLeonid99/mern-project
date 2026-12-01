// server/tests/allPrompts.test.js
// Tests for the cross-project Prompt Library: the rule in promptEntries.js and the route (fake models, no database).
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { summariseAllPrompts } = require('../utils/promptEntries');
const createAllPromptsRouter = require('../routes/allPromptsRoutes');

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccccccccccc';

const makeProject = (id, name, fields) => ({ _id: id, name, archived: false, members: [{ email: 'demo@example.com' }], ...fields });
const makeTask = (id, projectId, fields) => ({
  _id: id,
  projectId,
  title: `Task ${id}`,
  status: 'todo',
  type: 'feature',
  context: '',
  contextTool: null,
  createdAt: '2026-11-01T10:00:00Z',
  ...fields,
});
const makeRecord = (id, taskId, projectId, fields = {}) => ({
  _id: id,
  taskId,
  projectId,
  authorName: 'Prompt Author',
  briefing: 'Saved briefing',
  tool: 'ChatGPT',
  outcome: 'worked',
  createdAt: '2026-11-12T10:00:00Z',
  ...fields,
});

test('summariseAllPrompts: every prompt gets its project name, and archived projects are marked', () => {
  const projects = [makeProject(A, 'Alpha'), makeProject(B, 'Beta', { archived: true })];
  const tasks = [
    makeTask('1', A, { context: 'prompt a', contextTool: 'Claude' }),
    makeTask('2', B, { context: 'prompt b' }),
    makeTask('3', A, {}), // no prompt
  ];
  const records = [makeRecord('r1', '1', A, { briefing: 'Alpha record' }), makeRecord('r2', '2', B, { tool: null, outcome: null })];
  const { prompts, stats, projects: list } = summariseAllPrompts(projects, tasks, records);
  assert.deepEqual(prompts.map((p) => [p.taskId, p.projectName]).sort(), [['1', 'Alpha'], ['2', 'Beta (archived)']]);
  assert.equal(prompts.find((prompt) => prompt.taskId === '1').briefing, 'Alpha record');
  assert.deepEqual(stats, {
    totalTasks: 3,
    withPrompts: 2,
    totalEntries: 2,
    byTool: { ChatGPT: 1, none: 1 },
    byOutcome: { worked: 1, none: 1 },
  });
  assert.deepEqual(list.map((p) => p.name), ['Alpha', 'Beta (archived)']);
});

test('summariseAllPrompts: tasks of projects that are not in the list are ignored', () => {
  const projects = [makeProject(A, 'Alpha')];
  const tasks = [makeTask('1', A), makeTask('2', C)];
  const { prompts, stats } = summariseAllPrompts(projects, tasks, [makeRecord('r1', '1', A), makeRecord('r2', '2', C)]);
  assert.deepEqual(prompts.map((p) => p.taskId), ['1']);
  assert.equal(stats.totalTasks, 1);
});

// ---- The route, with fake models --------------------------------------------------------
async function withServer(projects, tasks, records, check) {
  const taskQueries = [];
  const ProjectModel = {
    find: (query) => ({
      lean: async () => projects.filter((project) => project.members.some((member) => member.email === query['members.email'])),
    }),
  };
  const TaskModel = {
    find: (query) => ({
      lean: async () => {
        taskQueries.push(query);
        return tasks.filter((task) => query.projectId.$in.includes(task.projectId));
      },
    }),
  };
  const PromptRecordModel = {
    find: (query) => ({
      lean: async () => records.filter((record) =>
        query.projectId.$in.includes(record.projectId) && query.taskId.$in.includes(record.taskId) &&
        (!query.inLibrary || record.inLibrary !== query.inLibrary.$ne),
      ),
    }),
  };
  const app = express();
  app.use('/api/prompts', createAllPromptsRouter({ ProjectModel, TaskModel, PromptRecordModel }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/prompts`);
    await check(response.status, await response.json(), taskQueries);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

test('route: returns the prompts of the projects the user is a member of, and no others', () => {
  const projects = [
    makeProject(A, 'Alpha'),
    makeProject(B, 'Beta', { members: [{ email: 'someone@else.com' }] }), // not mine
  ];
  const tasks = [makeTask('1', A, { context: 'mine' }), makeTask('2', B, { context: 'secret' })];
  const records = [
    makeRecord('r1', '1', A, { briefing: 'Mine record' }),
    makeRecord('current', '1', A, { briefing: 'Current task briefing', inLibrary: false }),
    makeRecord('r2', '2', B, { briefing: 'Secret record' }),
  ];
  return withServer(projects, tasks, records, (status, body) => {
    assert.equal(status, 200);
    assert.deepEqual(body.data.prompts.map((p) => p.title), ['Task 1']);
    assert.deepEqual(body.data.prompts.map((p) => p.briefing), ['Mine record']);
    assert.deepEqual(body.data.projects.map((p) => p.name), ['Alpha']);
  });
});

test('route: a user with no projects gets an empty library and no tasks are read', () =>
  withServer([], [makeTask('1', A, { context: 'x' })], [], (status, body, taskQueries) => {
    assert.equal(status, 200);
    assert.deepEqual(body.data.prompts, []);
    assert.equal(body.data.stats.totalTasks, 0);
    assert.equal(taskQueries.length, 0);
  }));
