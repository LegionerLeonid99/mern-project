// client/src/utils/promptView.test.js
// Unit tests for the Prompt Library search, filters, sort and copy text. They need no browser or server.
// Run with: node --test src/utils/promptView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_TOOL,
  extractPromptUsed,
  filterPrompts,
  metaParts,
  outcomeOptions,
  projectOptions,
  promptRecordMarkdown,
  promptText,
  sortPrompts,
  toolOptions,
} from './promptView.js';

const prompts = [
  { entryId: '1', title: 'Login page', briefing: '## Background\nForm background\n\n## Prompt Used\nAsk Claude for a form\n\n## Tried so far\nNothing yet', note: 'Worked first time', tool: 'Claude', outcome: 'worked', projectId: 'p1', projectName: 'Alpha', assigneeUserId: 'me@test.com', authorName: 'Anna', savedAt: '2026-11-10T10:00:00Z', status: 'done', type: 'feature' },
  { entryId: '2', title: 'Sort function', briefing: '## Prompt Used\nCursor wrote the sort', note: 'Needed cleanup', tool: 'Cursor', outcome: 'partly', projectId: 'p2', projectName: 'Beta', assigneeUserId: 'other@test.com', authorName: 'Ben', savedAt: '2026-11-12T10:00:00Z', status: 'review', type: 'bug' },
  { entryId: '3', title: 'API notes', briefing: '## Background\nOnly background', note: '', tool: null, outcome: null, projectId: 'p1', projectName: 'Alpha', assigneeUserId: null, savedAt: '2026-11-01T10:00:00Z', status: 'todo', type: 'feature' },
];
const titles = (list) => list.map((p) => p.title);

test('extractPromptUsed: returns the text under the Prompt Used heading only', () => {
  assert.equal(extractPromptUsed(prompts[0].briefing), 'Ask Claude for a form');
});

test('extractPromptUsed: works when it is the last part, in any heading level or case', () => {
  assert.equal(extractPromptUsed('# background\nx\n### PROMPT USED\nlast line'), 'last line');
});

test('extractPromptUsed: no such heading gives an empty string', () => {
  assert.equal(extractPromptUsed(prompts[2].briefing), '');
  assert.equal(extractPromptUsed(undefined), '');
});

test('promptText: uses the prompt part, else the briefing without its headings, else nothing', () => {
  assert.equal(promptText(prompts[0]), 'Ask Claude for a form');
  assert.equal(promptText(prompts[2]), 'Only background');
  assert.equal(promptText({ briefing: '## Background\n\n## Prompt Used' }), '');
});

test('promptText: an older entry with only contextSnapshot still works', () => {
  assert.equal(promptText({ contextSnapshot: '## Background\nOld text' }), 'Old text');
});

test('no search and all filters keeps everything in the same order', () => {
  assert.deepEqual(titles(filterPrompts(prompts)), ['Login page', 'Sort function', 'API notes']);
});

test('search looks in the title, briefing, note, author and project, ignoring upper and lower case', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'LOGIN' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'cursor wrote' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'beta' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'cleanup' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'anna' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'background' })), ['Login page', 'API notes']);
  assert.deepEqual(titles(filterPrompts(prompts, { search: '  no match at all  ' })), []);
});

test('the outcome filter selects saved outcomes and leaves out records with none', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'worked' })), ['Login page']);
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'partly' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { outcome: 'didnt_work' })), []);
});

test('the tool filter picks one tool, or the prompts with no tool', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { tool: 'Cursor' })), ['Sort function']);
  assert.deepEqual(titles(filterPrompts(prompts, { tool: NO_TOOL })), ['API notes']);
});

test('the project and assignee filters', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { project: 'p1' })), ['Login page', 'API notes']);
  assert.deepEqual(titles(filterPrompts(prompts, { assignee: 'me@test.com' })), ['Login page']);
});

test('all the filters work together', () => {
  assert.deepEqual(titles(filterPrompts(prompts, { search: 'sort', tool: 'Claude' })), []);
  assert.deepEqual(
    titles(filterPrompts(prompts, { project: 'p1', tool: 'Claude', outcome: 'worked', assignee: 'me@test.com' })),
    ['Login page'],
  );
});

test('sortPrompts: by date or title in both directions, without changing the original list', () => {
  assert.deepEqual(titles(sortPrompts(prompts)), ['Sort function', 'Login page', 'API notes']); // newest first is the default
  assert.deepEqual(titles(sortPrompts(prompts, 'date', 'desc')), ['Sort function', 'Login page', 'API notes']);
  assert.deepEqual(titles(sortPrompts(prompts, 'date', 'asc')), ['API notes', 'Login page', 'Sort function']);
  assert.deepEqual(titles(sortPrompts(prompts, 'title', 'asc')), ['API notes', 'Login page', 'Sort function']);
  assert.deepEqual(titles(sortPrompts(prompts, 'title', 'desc')), ['Sort function', 'Login page', 'API notes']);
  assert.deepEqual(titles(prompts), ['Login page', 'Sort function', 'API notes']);
});

test('metaParts: project only when asked for, readable stage, outcome and author fallbacks', () => {
  assert.deepEqual(metaParts(prompts[0], { showProject: true }), ['Alpha', 'Done', 'Feature', 'Worked', 'Anna']);
  assert.deepEqual(metaParts(prompts[1]), ['Review', 'Bug', 'Partly', 'Ben']);
  assert.deepEqual(metaParts(prompts[2]), ['To Do', 'Feature', 'Outcome not recorded', 'Author unavailable']);
});

test('promptRecordMarkdown: title, tool, outcome, the briefing and the note', () => {
  const markdown = promptRecordMarkdown(prompts[0]);
  assert.match(markdown, /^# Login page/);
  assert.match(markdown, /AI Tool: Claude/);
  assert.match(markdown, /Outcome: Worked/);
  assert.match(markdown, /## Prompt Used\nAsk Claude for a form/);
  assert.match(markdown, /## Outcome note\nWorked first time/);
  assert.match(promptRecordMarkdown(prompts[2]), /Outcome: Not recorded/);
});

test('outcomeOptions uses readable labels and record counts', () => {
  assert.deepEqual(outcomeOptions({ worked: 2, partly: 1 }).map((o) => o.label), [
    'All outcomes', 'Worked (2)', 'Partly (1)', "Didn't work",
  ]);
});

test('toolOptions: each tool with its count, and "No tool set" last', () => {
  assert.deepEqual(toolOptions({ none: 1, Cursor: 1, Claude: 2 }).map((o) => o.label), [
    'All tools', 'Claude (2)', 'Cursor (1)', 'No tool set (1)',
  ]);
});

test('projectOptions: only projects that have prompts, with their counts', () => {
  const projects = [{ id: 'p1', name: 'Alpha' }, { id: 'p2', name: 'Beta' }, { id: 'p3', name: 'Gamma (none)' }];
  assert.deepEqual(projectOptions(projects, prompts).map((o) => o.label), ['All projects', 'Alpha (2)', 'Beta (1)']);
});