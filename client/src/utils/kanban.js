// Defines board rules and helpers for assignment, deliverables, briefings, and task exports.
import { initialsFor as baseInitialsFor } from './assignees.js';

// Keep this in sync with task title validation in server/kanban/validation.js.
export const TASK_TITLE_MAX_LENGTH = 200;

// Contributors can reassign their own or unassigned tasks using the permissions from the API.
export function canReassignTask(permissions, task, isOwnTask) {
  return (
    Array.isArray(permissions) &&
    permissions.includes('assign_tasks') &&
    (!String(task?.assigneeUserId ?? '').trim() ||
      permissions.includes('edit_all_tasks') ||
      isOwnTask(task))
  );
}

export const STAGES = [
  { id: 'todo', label: 'To Do' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];
export function stageLabel(id) {
  return STAGES.find((stage) => stage.id === id)?.label;
}

export function assigneeDisplayName(member, fallback = 'Unassigned', { nameOnly = false } = {}) {
  return nameOnly ? (member?.name ?? fallback) : member?.name || member?.email || fallback;
}

export const CONTEXT_TEMPLATE =
  '## Background\n\n## Constraints\n\n## Prompt Used\n\n## Tried so far\n\n## Pick up\n';
const BRIEFING_HEADING = /^\s*#{1,6}\s.*$/gm;
export function hasRealBriefing(value) {
  return typeof value === 'string' && value.replace(BRIEFING_HEADING, '').trim().length > 0;
}
export const hasLoggedContext = hasRealBriefing;
export const DELIVERABLES = [
  { id: 'presentation', label: 'Presentation' },
  { id: 'demo', label: 'Demo' },
  { id: 'report', label: 'Report' },
  { id: 'documentation', label: 'Documentation' },
];
export const TASK_PRIORITIES = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];
export const EMPTY_FILTERS = {
  search: '',
  assignee: '*',
  project: '*',
  type: 'all',
  due: 'all',
  priority: 'all',
};
export function memberEmail(member) {
  return typeof member?.email === 'string' ? member.email.trim().toLowerCase() : '';
}
export function findMemberByAssignee(members, assigneeUserId) {
  if (!assigneeUserId || !Array.isArray(members)) return undefined;
  const target = String(assigneeUserId).trim();
  const targetLower = target.toLowerCase();
  return members.find(
    (member) =>
      memberEmail(member) === targetLower || (member?.userId && String(member.userId) === target),
  );
}
export function canonicalAssigneeEmail(assigneeUserId, members) {
  return memberEmail(findMemberByAssignee(members, assigneeUserId));
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function initials(name) {
  return baseInitialsFor(name, '');
}
const PROMPT_OUTCOME_LABELS = {
  worked: 'Worked',
  partly: 'Partly',
  didnt_work: "Didn't work",
};

function markdownQuote(text) {
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
}

function briefingMarkdown(record) {
  const briefing = record.briefing || record.contextSnapshot;
  return [
    `- **AI tool:** ${record.tool || 'Not recorded'}`,
    `- **Outcome:** ${PROMPT_OUTCOME_LABELS[record.outcome] || 'Not recorded'}`,
    '',
    briefing ? markdownQuote(briefing) : 'No briefing was saved.',
    ...(record.note ? ['', '**Outcome details**', '', markdownQuote(record.note)] : []),
  ].join('\n');
}

export function taskContextMarkdown(
  task,
  { comments = [], records = [], members = [], currentBriefing = null } = {},
) {
  const assignee = findMemberByAssignee(members, task.assigneeUserId);
  const status = stageLabel(task.status);
  const priority = TASK_PRIORITIES.find(({ id }) => id === task.priority)?.label;
  const details = [
    `- **Type:** ${task.type === 'bug' ? 'Bug' : task.type === 'feature' ? 'Feature' : task.type || 'Not set'}`,
    `- **Status:** ${status || task.status || 'Not set'}`,
    `- **Assignee:** ${assigneeDisplayName(assignee, task.assigneeUserId || undefined)}`,
    `- **Priority:** ${priority || task.priority || 'Not set'}`,
    `- **Due date:** ${task.dueDate || 'No due date'}`,
    `- **Created:** ${task.createdAt || task.createdDate || 'Not recorded'}`,
  ].join('\n');
  const latestLibraryBriefing = records[0] ?? { briefing: task.context, tool: task.contextTool };
  const history = records
    .map((record, index) => {
      const attribution = [record.authorName, record.createdAt].filter(Boolean).join(' · ');
      return [
        `### Record ${records.length - index}`,
        ...(attribution ? [attribution] : []),
        briefingMarkdown(record),
      ].join('\n\n');
    })
    .join('\n\n');
  const discussion = comments
    .map(({ authorName, createdAt, text }) => {
      const attribution = [authorName || 'Unknown author', createdAt].filter(Boolean).join(' · ');
      return `${attribution}\n\n${markdownQuote(text)}`;
    })
    .join('\n\n');

  return [
    `# ${task.title.trim()}`,
    `## Description\n\n${task.description || 'No description.'}`,
    `## Task details\n\n${details}`,
    `## AI Briefing\n\n${briefingMarkdown(latestLibraryBriefing)}`,
    ...(currentBriefing
      ? [
          `## Current task briefing (not in the Prompt Library)\n\n${briefingMarkdown(currentBriefing)}`,
        ]
      : []),
    `## Prompt Library history\n\n${history || 'No saved prompt records.'}`,
    `## Comments\n\n${discussion || 'No comments.'}`,
  ].join('\n\n');
}
export function isWebUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !!url.hostname;
  } catch {
    return false;
  }
}
export function saveDeliverableLink(group, fields, id) {
  const url = fields.url.trim();
  if (!isWebUrl(url)) throw new Error('Enter a complete http:// or https:// URL.');
  const link = {
    id: fields.id || id,
    projectId: group.projectId,
    type: group.type,
    title: fields.title?.trim() || url,
    url,
  };
  return {
    ...group,
    links: fields.id
      ? group.links.map((item) => (item.id === fields.id ? link : item))
      : [...group.links, link],
  };
}
export function removeDeliverableLink(group, id) {
  return { ...group, links: group.links.filter((link) => link.id !== id) };
}
