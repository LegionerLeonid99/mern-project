// client/src/utils/promptView.test.js
// Unit tests for the Prompt Library search and filters. They need no browser or server.
// Run with: node --test src/utils/promptView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_TOOL,
  filterPrompts,
  outcomeOptions,
  projectOptions,
  promptRecordMarkdown,
  toolOptions,
} from './promptView.js';

const prompts = [
  { title: 'Login page', contextSnapshot: 'Form background', prompt: 'Asked Claude for a form', note: 'Worked first time', tool: 'Claude', outcome: 'worked', projectId: 'p1', projectName: 'Alpha', assigneeUserId: 'me@test.com' },
  { title: 'Sort function', contextSnapshot: 'Sorting background', prompt: 'Cursor wrote the sort', note: 'Needed cleanup', tool: 'Cursor', outcome: 'partly', projectId: 'p2', projectName: 'Beta', assigneeUserId: 'other@test.com' },
  { title: 'API notes', contextSnapshot: 'No tool picked here', prompt: '', note: '', tool: null, outcome: null, projectId: 'p1', projectName: 'Alpha', assigneeUserId: null, kind: 'context_only' },
];
const titles = (list) => list.map((p) => p.title);

test('no search and all tools keeps everything in the same order', () => {
  assert.deepEqual(titles(filterPrompts(prompts)), ['Login page', 'Sort function', 'API notes']);
});

test('search looks in the title, the prompt text and the project name, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'LOGIN' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'wrote the sort' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'beta' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'cleanup' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'background' })), ['Login page', 'Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: '  nothing  ' })), []);
});

test('the outcome filter selects saved outcomes and excludes context-only entries', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'worked' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'partly' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'didnt_work' })), []);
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

test('search, tool, outcome, project and assignee work together', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'sort', tool: 'Claude' })), []);
  assert.deepEqual(titles(filterPrompts(prompts, { project: 'p1', tool: 'Claude', outcome: 'worked', assignee: 'me@test.com' })), ['Login page']);
});

test('outcomeOptions uses readable labels and record counts', () => {
  assert.deepEqual(outcomeOptions({ worked: 2, partly: 1 }).map((option) => option.label), [
    'All outcomes', 'Worked (2)', 'Partly (1)', "Didn't work",
  ]);
});

test('promptRecordMarkdown copies one record and its snapshot fields', () => {
  const markdown = promptRecordMarkdown(prompts[0]);
  assert.match(markdown, /# Login page/);
  assert.match(markdown, /## Context\nForm background/);
  assert.match(markdown, /## Prompt\nAsked Claude for a form/);
  assert.match(markdown, /AI Tool: Claude/);
  assert.match(markdown, /Outcome: Worked/);
  assert.match(markdown, /## Note\nWorked first time/);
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
