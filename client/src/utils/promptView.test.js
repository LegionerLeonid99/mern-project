// client/src/utils/promptView.test.js
// Unit tests for the Prompt Library search and filters. They need no browser or server.
// Run with: node --test src/utils/promptView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_TOOL, filterPrompts, toolOptions, projectOptions } from './promptView.js';

const prompts = [
  { title: 'Login page', context: 'Asked Claude for a form', tool: 'Claude', projectId: 'p1', projectName: 'Alpha', assigneeUserId: 'me@test.com' },
  { title: 'Sort function', context: 'Cursor wrote the sort', tool: 'Cursor', projectId: 'p2', projectName: 'Beta', assigneeUserId: 'other@test.com' },
  { title: 'API notes', context: 'No tool picked here', tool: null, projectId: 'p1', projectName: 'Alpha', assigneeUserId: null },
];
const titles = (list) => list.map((p) => p.title);

test('no search and all tools keeps everything in the same order', () => {
  assert.deepEqual(titles(filterPrompts(prompts)), ['Login page', 'Sort function', 'API notes']);
});

test('search looks in the title, the prompt text and the project name, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'LOGIN' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'wrote the sort' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'beta' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: '  nothing  ' })), []);
});

test('the tool filter picks one tool, or the prompts with no tool', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { tool: 'Cursor' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { tool: NO_TOOL })), ['API notes']);
});

test('the project filter picks one project', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { project: 'p1' })), ['Login page', 'API notes']);
});

test('the assignee filter only keeps prompts on tasks assigned to that person', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { assignee: 'me@test.com' })), ['Login page']);
});

test('search, tool, project and assignee work together', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'sort', tool: 'Claude' })), []);
  assert.deepEqual(titles(filterPrompts(prompts, { project: 'p1', tool: 'Claude', assignee: 'me@test.com' })), ['Login page']);
});

test('toolOptions: lists each tool with its count and puts "No tool set" last', () => {
  const options = toolOptions({ none: 1, Cursor: 1, Claude: 2 });
  assert.deepEqual(options.map((o) => o.label), ['All tools', 'Claude (2)', 'Cursor (1)', 'No tool set (1)']);
});

test('projectOptions: only projects that have prompts, with their counts', () => {
  const projects = [
    { id: 'p1', name: 'Alpha' },
    { id: 'p2', name: 'Beta' },
    { id: 'p3', name: 'Gamma (no prompts)' },
  ];
  assert.deepEqual(projectOptions(projects, prompts).map((o) => o.label), ['All projects', 'Alpha (2)', 'Beta (1)']);
});