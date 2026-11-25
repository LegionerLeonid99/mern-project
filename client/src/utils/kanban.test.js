import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineState } from './deadline.js';
import { filterTasks } from './taskFilters.js';
import {
  canonicalAssigneeEmail,
  findMemberByAssignee,
  memberEmail,
  taskContextMarkdown,
  taskMarkdown,
} from './kanban.js';

test('assignee helpers use lowercase email and resolve legacy userId without matching names', () => {
  const members = [{ userId: 'user-1', email: 'MEMBER@Example.com', name: 'Same Name' }];
  assert.equal(memberEmail(members[0]), 'member@example.com');
  assert.equal(findMemberByAssignee(members, 'user-1'), members[0]);
  assert.equal(findMemberByAssignee(members, 'MEMBER@example.com'), members[0]);
  assert.equal(findMemberByAssignee(members, 'Same Name'), undefined);
  assert.equal(canonicalAssigneeEmail('user-1', members), 'member@example.com');
});

test('card context copy includes the saved comments in order', () => {
  assert.equal(
    taskContextMarkdown({ title: 'Review', description: 'Run the demo', context: '## Background' }, [
      { authorName: 'Alex', text: 'First line\nSecond line' },
      { authorName: 'Sam', text: 'Ready' },
    ]),
    '# Review\n\n## Description\n\nRun the demo\n\n## AI Briefing\n\n## Background\n\n## Comments\n\nAlex\n\n> First line\n> Second line\n\nSam\n\n> Ready',
  );
});

test('deadline states compare calendar dates and exclude completed tasks from overdue', () => {
  const now = new Date(2026, 10, 16, 23, 59);
  const state = (dueDate, status = 'todo') => deadlineState({ dueDate, status }, now);
  assert.equal(state('2026-11-15'), 'overdue');
  assert.equal(state('2026-11-16'), 'today');
  assert.equal(state('2026-11-19'), 'soon');
  assert.equal(state('2026-11-20'), 'later');
  assert.equal(state('2026-02-30'), 'none');
  assert.equal(state(null), 'none');
  assert.equal(state('2026-11-15', 'done'), 'done');
});

test('priority filtering combines with the date filter and retains older tasks when cleared', () => {
  const now = new Date(2026, 10, 24);
  const tasks = [
    { id: 'legacy', title: 'No stored priority', dueDate: '2026-11-24' },
    { id: 'today', title: 'High today', priority: 'high', dueDate: '2026-11-24' },
    { id: 'later', title: 'High later', priority: 'high', dueDate: '2026-12-01' },
  ];
  assert.deepEqual(filterTasks(tasks, { priority: 'high', due: 'today' }, now).map(({ id }) => id), ['today']);
  assert.deepEqual(filterTasks(tasks, { priority: 'all' }, now).map(({ id }) => id), ['legacy', 'today', 'later']);
});

test('filters combine without changing the source array', () => {
  const tasks = [
    {
      id: '1',
      title: 'Fix login',
      type: 'bug',
      status: 'todo',
      assigneeUserId: 'a',
      dueDate: '2026-11-15',
    },
    {
      id: '2',
      title: 'Fix layout',
      type: 'bug',
      status: 'done',
      assigneeUserId: 'a',
      dueDate: '2026-11-14',
    },
    {
      id: '3',
      title: 'Create board',
      type: 'feature',
      status: 'todo',
      assigneeUserId: null,
      dueDate: null,
    },
  ];
  const now = new Date(2026, 10, 16);
  assert.deepEqual(
    filterTasks(tasks, { search: ' FIX ', assignee: 'a', type: 'bug', overdue: true }, now).map(
      (item) => item.id,
    ),
    ['1'],
  );
  assert.deepEqual(
    filterTasks(tasks, { assignee: '' }, now).map((item) => item.id),
    ['3'],
  );
  assert.deepEqual(
    filterTasks(tasks, {}, now).map((item) => item.id),
    ['2', '1', '3'],
  );
  assert.deepEqual(
    tasks.map((item) => item.id),
    ['1', '2', '3'],
  );
});

test('assignee filtering uses email while matching legacy userId tasks', () => {
  const members = [{ userId: 'legacy-id', email: 'person@example.com', name: 'Person' }];
  const tasks = [
    { id: 'legacy', title: 'Legacy', assigneeUserId: 'legacy-id' },
    { id: 'email', title: 'Email', assigneeUserId: 'person@example.com' },
  ];
  assert.deepEqual(
    filterTasks(tasks, { assignee: 'person@example.com' }, undefined, members).map(({ id }) => id),
    ['legacy', 'email'],
  );
});

test('calendar project and date filters combine without excluding undated completed tasks', () => {
  const now = new Date(2026, 10, 24);
  const tasks = [
    { id: '1', title: 'Today', projectId: 'a', status: 'todo', dueDate: '2026-11-24' },
    { id: '2', title: 'Soon', projectId: 'a', status: 'todo', dueDate: '2026-11-27' },
    { id: '3', title: 'Other project', projectId: 'b', status: 'todo', dueDate: '2026-11-27' },
    { id: '4', title: 'Undated', projectId: 'a', status: 'done', dueDate: null },
  ];
  assert.deepEqual(filterTasks(tasks, { project: 'a', due: 'today' }, now).map(({ id }) => id), ['1']);
  assert.deepEqual(filterTasks(tasks, { project: 'a', due: 'soon' }, now).map(({ id }) => id), ['2']);
  assert.deepEqual(filterTasks(tasks, { due: 'soon' }, now).map(({ id }) => id), ['2', '3']);
  assert.deepEqual(filterTasks(tasks, { due: 'undated' }, now).map(({ id }) => id), ['4']);
});

test('Markdown preserves multiline prompts and results from the current draft', () => {
  assert.equal(
    taskMarkdown({
      title: ' Task ',
      description: 'First\nSecond',
      context: 'Prompt\n```js\ncode()\n```\nResult',
    }),
    '# Task\n\n## Description\n\nFirst\nSecond\n\n## Context\n\nPrompt\n```js\ncode()\n```\nResult',
  );
});
