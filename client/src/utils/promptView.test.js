// client/src/utils/promptView.test.js
// Unit tests for the Prompt Library search and tool filter. They need no browser or server.
// Run with: node --test src/utils/promptView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_TOOL, filterPrompts, toolOptions } from './promptView.js';

const prompts = [
  { title: 'Login page', context: 'Asked Claude for a form', tool: 'Claude' },
  { title: 'Sort function', context: 'Cursor wrote the sort', tool: 'Cursor' },
  { title: 'API notes', context: 'No tool picked here', tool: null },
];
const titles = (list) => list.map((p) => p.title);

test('no search and all tools keeps everything in the same order', () => {
  assert.deepEqual(titles(filterPrompts(prompts)), ['Login page', 'Sort function', 'API notes']);
});

test('search looks in the title and in the prompt text, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'LOGIN' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'wrote the sort' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: '  nothing  ' })), []);
});

test('the tool filter picks one tool, or the prompts with no tool', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { tool: 'Cursor' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { tool: NO_TOOL })), ['API notes']);
});

test('search and tool work together', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'sort', tool: 'Claude' })), []);
});

test('toolOptions: lists each tool with its count and puts "No tool set" last', () => {
  const options = toolOptions({ none: 1, Cursor: 1, Claude: 2 });
  assert.deepEqual(options.map((o) => o.label), ['All tools', 'Claude (2)', 'Cursor (1)', 'No tool set (1)']);
});