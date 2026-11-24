// client/src/utils/archiveView.test.js
// Unit tests for the Task Archive search. They need no browser or server.
// Run with: node --test src/utils/archiveView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { filterArchivedTasks } from './archiveView.js';

const tasks = [
  { title: 'Login page', description: 'Form and validation' },
  { title: 'Sort function', description: 'Used on the Projects page' },
  { title: 'API notes', description: '' },
];
const titles = (list) => list.map((task) => task.title);

test('an empty search keeps every task in the same order', () => {
  assert.deepEqual(titles(filterArchivedTasks(tasks, '')), ['Login page', 'Sort function', 'API notes']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, '   ')), ['Login page', 'Sort function', 'API notes']);
});

test('the search looks in the title and the description, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterArchivedTasks(tasks, 'LOGIN')), ['Login page']);
  assert.deepEqual(titles(filterArchivedTasks(tasks, 'projects page')), ['Sort function']);
});

test('a search with no match gives an empty list', () => {
  assert.deepEqual(filterArchivedTasks(tasks, 'nothing like this'), []);
});