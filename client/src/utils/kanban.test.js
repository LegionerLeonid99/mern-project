// Tests Kanban rules and utility functions without mounting the application.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import projectPermissions from '../../../server/middleware/projectPermissions.js';
import { dateParts, deadlineState, getDeadline } from './deadline.js';
import { filterTasks, hasTaskFilters } from './taskFilters.js';
import {
  EMPTY_FILTERS,
  canReassignTask,
  canonicalAssigneeEmail,
  findMemberByAssignee,
  isWebUrl,
  localDate,
  memberEmail,
  removeDeliverableLink,
  saveDeliverableLink,
  taskContextMarkdown,
} from './kanban.js';

const viewer = { userId: 'viewer-id', email: 'viewer@example.com' };
const otherAssignee = 'other@example.com';
const isOwnTask = ({ assigneeUserId }) =>
  canonicalAssigneeEmail(assigneeUserId, [viewer]) === viewer.email;

for (const [role, rule, assigneeUserId, allowed] of [
  ['Owner', 'can reassign another member’s task', otherAssignee, true],
  ['Project Manager', 'can reassign another member’s task', otherAssignee, true],
  ['Junior Developer', 'can reassign their own task stored by email', 'VIEWER@example.com', true],
  ['Junior Developer', 'can reassign their own task stored by legacy user ID', viewer.userId, true],
  ['Junior Developer', 'can reassign an unassigned task', null, true],
  ['Junior Developer', 'cannot reassign another member’s task', otherAssignee, false],
  ['Observer', 'cannot reassign their own task', viewer.email, false],
  ['Observer', 'cannot reassign an unassigned task', null, false],
]) {
  test(`${role} ${rule}`, () => {
    const permissions = projectPermissions.getPermissions(role);
    assert.equal(canReassignTask(permissions, { assigneeUserId }, isOwnTask), allowed);
  });
}

test('reassignment is denied when permissions are missing', () => {
  assert.equal(canReassignTask(null, { assigneeUserId: viewer.email }, isOwnTask), false);
});

for (const [description, url, valid] of [
  ['an HTTP URL', 'http://example.com/demo', true],
  ['an HTTPS URL', 'https://example.com/demo', true],
  ['a relative path', '/demo', false],
  ['a bare hostname', 'example.com', false],
  ['a non-web protocol', 'ftp://example.com/demo', false],
  ['a URL without a hostname', 'https://', false],
]) {
  test(`URL validation ${valid ? 'accepts' : 'rejects'} ${description}`, () => {
    assert.equal(isWebUrl(url), valid);
  });
}

const demoLink = { id: 'demo-1', url: 'https://example.com/demo-1' };
const secondLink = { id: 'demo-2', url: 'https://example.com/demo-2' };
const deliverable = { projectId: 'project-1', type: 'demo', links: [demoLink, secondLink] };

test('adding a deliverable link appends it with a trimmed URL and a fallback title', () => {
  const url = 'https://example.com/demo-3';
  const updated = saveDeliverableLink(deliverable, { url: `  ${url}  `, title: ' ' }, 'demo-3');
  assert.deepEqual(updated.links, [
    demoLink,
    secondLink,
    { id: 'demo-3', projectId: 'project-1', type: 'demo', title: url, url },
  ]);
  assert.equal(deliverable.links.length, 2);
});

test('editing a deliverable link preserves its ID, position, and sibling link', () => {
  const url = 'https://example.com/revised-demo';
  const updated = saveDeliverableLink(
    deliverable,
    { id: demoLink.id, url, title: ' Demo ' },
    'unused',
  );
  assert.deepEqual(updated.links, [
    { id: demoLink.id, projectId: 'project-1', type: 'demo', title: 'Demo', url },
    secondLink,
  ]);
  assert.equal(deliverable.links[0].url, 'https://example.com/demo-1');
});

test('saving a deliverable link rejects an incomplete URL', () => {
  assert.throws(
    () => saveDeliverableLink(deliverable, { url: 'example.com' }, 'demo-3'),
    /Enter a complete http:\/\/ or https:\/\/ URL/,
  );
});

test('removing a deliverable link removes only the matching ID', () => {
  const updated = removeDeliverableLink(deliverable, demoLink.id);
  assert.deepEqual(updated.links, [secondLink]);
  assert.equal(deliverable.links.length, 2);
});

test('default and omitted filter fields are inactive', () => {
  assert.equal(hasTaskFilters(EMPTY_FILTERS), false);
  assert.equal(hasTaskFilters({ project: null }), false);
});

test('filtering for unassigned tasks counts as an active filter', () => {
  assert.equal(hasTaskFilters({ assignee: '' }), true);
});

test('a selected project counts as an active filter', () => {
  assert.equal(hasTaskFilters({ project: 'project-1' }), true);
});

test('date keys round-trip the local calendar day', () => {
  const parts = dateParts('2028-02-29');
  assert.deepEqual([parts.year, parts.month, parts.day], [2028, 2, 29]);
  assert.equal(localDate(parts.date), '2028-02-29');
});

test('date keys reject a leap day in a non-leap year', () => {
  assert.equal(dateParts('2027-02-29'), null);
});

test('deadline labels provide a fallback for an invalid due date', () => {
  assert.equal(getDeadline({ dueDate: '2027-02-29' }).label, 'No due date');
});

test('assignee helpers use lowercase email and resolve legacy userId without matching names', () => {
  const members = [{ userId: 'user-1', email: 'MEMBER@Example.com', name: 'Same Name' }];
  assert.equal(memberEmail(members[0]), 'member@example.com');
  assert.equal(findMemberByAssignee(members, 'user-1'), members[0]);
  assert.equal(findMemberByAssignee(members, 'MEMBER@example.com'), members[0]);
  assert.equal(findMemberByAssignee(members, 'Same Name'), undefined);
  assert.equal(canonicalAssigneeEmail('user-1', members), 'member@example.com');
});

test('card Markdown labels the current briefing separately from Library history', () => {
  const markdown = taskContextMarkdown(
    { title: 'Review' },
    {
      currentBriefing: {
        briefing: 'Current task briefing.',
        tool: 'Cursor',
        outcome: 'worked',
        note: 'Useful result.',
      },
    },
  );
  assert.match(markdown, /Current task briefing \(not in the Prompt Library\)/);
  assert.match(markdown, /Current task briefing\./);
  assert.match(markdown, /Useful result\./);
  assert.match(markdown, /Prompt Library history\n\nNo saved prompt records\./);
});

test('card Markdown exports task details, latest briefing, saved history, and comments', () => {
  const markdown = taskContextMarkdown(
    {
      title: 'Review',
      description: 'Run the demo',
      type: 'bug',
      status: 'review',
      assigneeUserId: 'sam@example.com',
      priority: 'high',
      dueDate: '2026-11-28',
      createdAt: '2026-11-25T12:30:00.000Z',
      context: 'Older task context',
    },
    {
      members: [{ email: 'sam@example.com', name: 'Sam' }],
      records: [
        {
          briefing: '## Background\n\nLatest plan',
          tool: 'Claude',
          outcome: 'worked',
          note: 'Passed\nReady',
          authorName: 'Sam',
          createdAt: '2026-11-27T09:30:00.000Z',
        },
        { contextSnapshot: 'Legacy record', tool: 'Cursor', outcome: 'partly' },
        { briefing: 'Initial attempt', tool: 'ChatGPT', outcome: 'didnt_work' },
      ],
      comments: [
        {
          authorName: 'Alex',
          createdAt: '2026-11-27T10:00:00.000Z',
          text: 'First line\nSecond line',
        },
        { authorName: 'Sam', text: 'Ready' },
      ],
    },
  );
  const [, sections] = markdown.split('## Task details\n\n');
  const [details, briefingAndHistory] = sections.split('\n\n## AI Briefing\n\n');
  const [briefing, historyAndComments] = briefingAndHistory.split(
    '\n\n## Prompt Library history\n\n',
  );
  const [history, comments] = historyAndComments.split('\n\n## Comments\n\n');
  assert.ok(markdown.startsWith('# Review\n\n## Description\n\nRun the demo'));
  assert.equal(
    details,
    [
      '- **Type:** Bug',
      '- **Status:** Review',
      '- **Assignee:** Sam',
      '- **Priority:** High',
      '- **Due date:** 2026-11-28',
      '- **Created:** 2026-11-25T12:30:00.000Z',
    ].join('\n'),
  );
  assert.equal(
    briefing,
    '- **AI tool:** Claude\n- **Outcome:** Worked\n\n> ## Background\n> \n> Latest plan\n\n**Outcome details**\n\n> Passed\n> Ready',
  );
  assert.ok(history.startsWith(`### Record 3\n\nSam · 2026-11-27T09:30:00.000Z\n\n${briefing}`));
  assert.match(
    history,
    /### Record 2[\s\S]+Outcome:\*\* Partly[\s\S]+> Legacy record[\s\S]+### Record 1[\s\S]+Outcome:\*\* Didn't work[\s\S]+> Initial attempt/,
  );
  assert.equal(
    comments,
    'Alex · 2026-11-27T10:00:00.000Z\n\n> First line\n> Second line\n\nSam\n\n> Ready',
  );
  assert.doesNotMatch(markdown, /Older task context/);
});

test('card Markdown falls back to task briefing, tool, and creation date without saved records', () => {
  const markdown = taskContextMarkdown({
    title: 'Legacy task',
    context: 'Original briefing',
    contextTool: 'ChatGPT',
    createdDate: '2026-11-25',
  });
  assert.match(markdown, /Created:\*\* 2026-11-25/);
  assert.match(markdown, /Assignee:\*\* Unassigned/);
  assert.match(
    markdown,
    /AI tool:\*\* ChatGPT\n- \*\*Outcome:\*\* Not recorded\n\n> Original briefing/,
  );
  assert.match(
    markdown,
    /## Prompt Library history\n\nNo saved prompt records\.\n\n## Comments\n\nNo comments\.$/,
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
  assert.deepEqual(
    filterTasks(tasks, { priority: 'high', due: 'today' }, now).map(({ id }) => id),
    ['today'],
  );
  assert.deepEqual(
    filterTasks(tasks, { priority: 'all' }, now).map(({ id }) => id),
    ['legacy', 'today', 'later'],
  );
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

test('calendar project, priority, and date filters combine and retain undated completed tasks', () => {
  const now = new Date(2026, 10, 24);
  const tasks = [
    { id: '1', title: 'Today', projectId: 'a', status: 'todo', dueDate: '2026-11-24' },
    {
      id: '2',
      title: 'Soon',
      projectId: 'a',
      status: 'todo',
      priority: 'high',
      dueDate: '2026-11-27',
    },
    {
      id: '3',
      title: 'Other project',
      projectId: 'b',
      status: 'todo',
      priority: 'high',
      dueDate: '2026-11-27',
    },
    { id: '4', title: 'Undated', projectId: 'a', status: 'done', dueDate: null },
  ];
  assert.deepEqual(
    filterTasks(tasks, { project: 'a', due: 'today' }, now).map(({ id }) => id),
    ['1'],
  );
  assert.deepEqual(
    filterTasks(tasks, { project: 'a', due: 'soon' }, now).map(({ id }) => id),
    ['2'],
  );
  assert.deepEqual(
    filterTasks(tasks, { due: 'soon' }, now).map(({ id }) => id),
    ['2', '3'],
  );
  assert.deepEqual(
    filterTasks(tasks, { project: 'a', due: 'soon', priority: 'high' }, now).map(({ id }) => id),
    ['2'],
  );
  assert.deepEqual(filterTasks(tasks, { project: 'a', due: 'soon', priority: 'low' }, now), []);
  assert.deepEqual(
    filterTasks(tasks, { due: 'undated' }, now).map(({ id }) => id),
    ['4'],
  );
});
