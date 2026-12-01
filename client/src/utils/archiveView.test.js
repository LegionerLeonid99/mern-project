// client/src/utils/archiveView.test.js
// Unit tests for the Task Archive search, filters and sort. They need no browser or server.
// Run with: node --test src/utils/archiveView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveFilterGroups, filterArchivedTasks, sortArchivedTasks, taskMetaParts } from './archiveView.js';

const tasks = [
  { title: 'Login page', description: 'Form and validation', type: 'feature', priority: 'high', tool: 'Claude', archivedAt: '2026-11-03T10:00:00Z', status: 'done' },
  { title: 'Sort function', description: 'Used on the Projects page', type: 'bug', priority: 'low', tool: null, archivedAt: '2026-11-05T10:00:00Z', status: 'done' },
  { title: 'api notes', description: '', type: 'feature', priority: null, tool: 'Claude', archivedAt: null, status: 'review' },
];
const titles = (list) => list.map((task) => task.title);

test('no search and no filters keeps every task in the same order', () => {
  assert.deepEqual(titles(filterArchivedTasks(tasks)), ['Login page', 'Sort function', 'api notes']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { search: '   ' })), ['Login page', 'Sort function', 'api notes']);
});

test('the search looks in the title and the description, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterArchivedTasks(tasks, { search: 'LOGIN' })), ['Login page']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { search: 'projects page' })), ['Sort function']);
  assert.deepEqual(filterArchivedTasks(tasks, { search: 'nothing like this' }), []);
});

test('the filters narrow the list and work together with the search', () => {
  assert.deepEqual(titles(filterArchivedTasks(tasks, { type: 'bug' })), ['Sort function']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { priority: 'high' })), ['Login page']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { tool: 'Claude' })), ['Login page', 'api notes']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { tool: 'none' })), ['Sort function']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, { tool: 'Claude', search: 'api' })), ['api notes']);
});

test('sort by date puts the newest first, and tasks with no date last', () => {
  assert.deepEqual(titles(sortArchivedTasks(tasks, 'date', 'desc')), ['Sort function', 'Login page', 'api notes']);
  assert.deepEqual(titles(sortArchivedTasks(tasks, 'date', 'asc')), ['api notes', 'Login page', 'Sort function']);
});

test('sort by title ignores upper and lower case, and the original list is not changed', () => {
  assert.deepEqual(titles(sortArchivedTasks(tasks, 'title', 'asc')), ['api notes', 'Login page', 'Sort function']);
  assert.deepEqual(titles(sortArchivedTasks(tasks, 'title', 'desc')), ['Sort function', 'Login page', 'api notes']);
  assert.deepEqual(titles(tasks), ['Login page', 'Sort function', 'api notes']);
});

test('the filter menu only offers groups that have a choice, with counts', () => {
  const groups = archiveFilterGroups(tasks);
  assert.deepEqual(groups.map((group) => group.key), ['type', 'priority', 'tool']);
});

test('a group with only one option is left out', () => {
  const same = [{ type: 'feature', priority: 'low', tool: null }, { type: 'feature', priority: 'low', tool: null }];
  assert.deepEqual(archiveFilterGroups(same), []);
});

test('taskMetaParts shows the stage, the type and the priority when there is one', () => {
  assert.deepEqual(taskMetaParts(tasks[0]), ['Done', 'Feature', 'High priority']);
  assert.deepEqual(taskMetaParts(tasks[2]), ['Review', 'Feature']);
});