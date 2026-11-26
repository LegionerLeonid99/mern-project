export const STAGES = [
  { id: 'todo', label: 'To Do' },
  { id: 'in-progress', label: 'In Progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];
export const CONTEXT_TEMPLATE =
  '## Background\n\n## Constraints\n\n## Tried so far\n\n## Pick up\n';

// A task's "context" field starts out as CONTEXT_TEMPLATE above — just the
// four section headings, nothing written under any of them yet. Counting
// that as "AI context logged" (as a plain `context && context.trim()` check
// does) is wrong: every new task would count as logged before anyone typed
// a word. This strips out heading lines (## ...) and blank lines first, so
// it only counts as logged once there's actual content under a heading (or
// anywhere else in the field).
export function hasLoggedContext(context) {
  if (!context) return false;
  const withoutHeadings = String(context)
    .split('\n')
    .filter((line) => !/^\s*##\s/.test(line))
    .join('\n')
    .trim();
  return withoutHeadings.length > 0;
}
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
export const EMPTY_FILTERS = { search: '', assignee: '*', project: '*', type: 'all', due: 'all', priority: 'all' };
export function memberEmail(member) {
  return typeof member?.email === 'string' ? member.email.trim().toLowerCase() : '';
}
export function findMemberByAssignee(members, assigneeUserId) {
  if (!assigneeUserId || !Array.isArray(members)) return undefined;
  const target = String(assigneeUserId).trim();
  const targetLower = target.toLowerCase();
  return members.find((member) =>
    memberEmail(member) === targetLower ||
    (member?.userId && String(member.userId) === target),
  );
}
export function canonicalAssigneeEmail(assigneeUserId, members) {
  return memberEmail(findMemberByAssignee(members, assigneeUserId));
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
export function emptyLinks(projectId) {
  return DELIVERABLES.map((item) => ({ ...item, projectId, type: item.id, links: [] }));
}
export function saveTaskRecord(fields, previous, projectId, id, now = new Date()) {
  const context = fields.context ?? '';
  const contextTool = fields.contextTool || null;
  const changed =
    context !== (previous?.context ?? '') || contextTool !== (previous?.contextTool ?? null);
  return {
    ...previous,
    ...fields,
    id: previous?.id ?? id,
    projectId,
    assigneeUserId: fields.assigneeUserId || null,
    dueDate: fields.dueDate || null,
    createdDate: previous?.createdDate ?? localDate(now),
    context,
    contextTool,
    contextUpdatedAt: changed ? now.toISOString() : (previous?.contextUpdatedAt ?? null),
  };
}
export function taskMarkdown(task) {
  return `# ${task.title.trim()}\n\n## Description\n\n${task.description || ''}\n\n## Context\n\n${task.context || ''}`;
}
export function taskContextMarkdown(task, comments) {
  const discussion = comments.map(({ authorName, text }) => {
    const quote = text.split(/\r?\n/).map((line) => `> ${line}`).join('\n');
    return `${authorName}\n\n${quote}`;
  }).join('\n\n');
  return `# ${task.title.trim()}\n\n## Description\n\n${task.description || ''}\n\n## AI Briefing\n\n${task.context || ''}\n\n## Comments\n\n${discussion || 'No comments.'}`;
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
export const LIVE_DEMO_URL = 'https://coursework-one-vibecoding-project-t.vercel.app/';
export function demoLinks(projectId) {
  return emptyLinks(projectId).map((group) => ({
    ...group,
    links: ['report', 'documentation'].includes(group.type)
      ? []
      : [
          {
            id: `seed-live-demo:${projectId}:${group.type}`,
            projectId,
            type: group.type,
            title: group.type === 'demo' ? 'Live prototype' : `${group.label} example`,
            url: LIVE_DEMO_URL,
          },
        ],
  }));
}
export function sampleContext(task) {
  return `## Background\n\nWe are working on "${task.title}" for the coursework project tracker.\n\n## Constraints\n\n- Use the existing React components and design tokens.\n- Keep data in localStorage and make the interaction keyboard accessible.\n\n## Tried so far\n\nPrompt: "Suggest a simple approach for ${task.title.toLowerCase()}."\nResult: Keep the change small, reuse the current UI, and check both the normal and empty states.\n\n## Pick up\n\n${task.status === 'done' ? 'The example is complete. Review the result when related work changes.' : 'Continue from the suggested approach, then verify the interaction and record the outcome here.'}\n`;
}

export function demoMembers() {
  return ['Amy Anderson', 'Ben Baker', 'Daniel Davis', 'Frank Foster', 'Grace Green'].map(
    (name, index) => ({ id: ['demo-1', 'demo-2', 'demo-4', 'demo-6', 'demo-7'][index], name }),
  );
}
export function demoProject(now = new Date()) {
  const projectId = 'demo-project';
  const date = (offset) => {
    const day = new Date(now);
    day.setDate(day.getDate() + offset);
    return localDate(day);
  };
  const definitions = [
    ['Design task cards', 'feature', 'todo', 'demo-1', 2],
    ['Fix calendar date labels', 'bug', 'in-progress', 'demo-2', -1],
    ['Review keyboard navigation', 'feature', 'review', 'demo-3', 0],
    ['Set up project workspace', 'feature', 'done', 'demo-1', -2],
    ['Add useful AI context', 'feature', 'todo', 'demo-4', 3],
    ['Check form validation', 'bug', 'in-progress', 'demo-4', 7],
    ['Plan the next review', 'feature', 'todo', null, null],
    ['Check task handoffs', 'feature', 'in-progress', 'demo-6', 4],
    ['Review calendar accessibility', 'feature', 'review', 'demo-7', 2],
    ['Fix long task title wrapping', 'bug', 'todo', 'demo-6', 5],
  ];
  return {
    id: projectId,
    name: 'Demo Projects',
    memberUserIds: ['demo-1', 'demo-2', 'demo-4', 'demo-6', 'demo-7'],
    tasks: definitions.map(([title, type, status, assigneeUserId, offset], index) => ({
      id: `demo-task-${index + 1}`,
      projectId,
      title,
      type,
      status,
      assigneeUserId: assigneeUserId === 'demo-3' ? 'demo-1' : assigneeUserId,
      description: 'A sample task for exploring the project tracker.',
      dueDate: offset === null ? null : date(offset),
      createdDate: date(-3),
      context: sampleContext({ title, status }),
      contextTool: 'ChatGPT',
      contextUpdatedAt: now.toISOString(),
    })),
    milestones: [
      {
        id: 'demo-milestone-1',
        projectId,
        title: 'Prototype review',
        description:
          'Review the task board and keyboard navigation before presenting the prototype.',
        taskIds: ['demo-task-1', 'demo-task-3'],
        targetDate: date(7),
        completed: false,
      },
      {
        id: 'demo-milestone-2',
        projectId,
        title: 'Workspace ready',
        description: 'Agree the initial project structure.',
        taskIds: ['demo-task-4'],
        targetDate: date(-2),
        completed: true,
      },
      {
        id: 'demo-milestone-3',
        projectId,
        title: 'Presentation ready',
        description: 'Prepare the final walkthrough.',
        taskIds: ['demo-task-7'],
        targetDate: date(10),
        completed: false,
      },
    ],
    anchors: demoLinks(projectId),
  };
}