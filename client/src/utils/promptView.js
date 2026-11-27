// client/src/utils/promptView.js
// How the Prompt Library works out what to show: search, filters, sort, and the text that gets copied.
// Plain functions with no React in them, so they are easy to test (same idea as projectView.js).

import { STAGES } from './kanban.js';

// The value used for prompts where no AI tool was chosen.
export const NO_TOOL = 'none';

export const OUTCOME_LABELS = {
  worked: 'Worked',
  partly: 'Partly',
  didnt_work: "Didn't work",
};

// What the library can be sorted by. The direction (newest or oldest first, A to Z or Z to A) is chosen separately.
export const SORT_FIELDS = [
  { value: 'date', label: 'Date saved' },
  { value: 'title', label: 'Title' },
];

// A line that is only a Markdown heading, like "## Background".
const HEADING_LINE = /^\s*#{1,6}\s.*$/gm;

// A record keeps everything in one "briefing" text now. contextSnapshot is the same text under its older name.
function briefingOf(entry) {
  return entry.briefing || entry.contextSnapshot || '';
}

// The text under the "## Prompt Used" heading of a briefing, or '' when the briefing has no such part.
export function extractPromptUsed(briefing = '') {
  const lines = briefing.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,6}\s*prompt used\s*$/i.test(line.trim()));
  if (start === -1) return '';
  const after = lines.slice(start + 1);
  const next = after.findIndex((line) => /^#{1,6}\s/.test(line.trim()));
  return (next === -1 ? after : after.slice(0, next)).join('\n').trim();
}

// What "Copy prompt" copies and what the card previews: the prompt that was used,
// or the whole briefing without its headings when nobody wrote that part.
export function promptText(entry) {
  const briefing = briefingOf(entry);
  return extractPromptUsed(briefing) || briefing.replace(HEADING_LINE, '').replace(/\n{3,}/g, '\n\n').trim();
}

// Returns the prompts that match everything that was chosen:
//   search   text in the title, briefing, note, author or project name
//   tool     'all', NO_TOOL, or the name of a tool such as 'Claude'
//   outcome  'all' or one of the OUTCOME_LABELS keys
//   project  'all' or a project id (only used on the page that shows all projects)
//   assignee an email: only prompts on tasks assigned to that person ('' means everyone)
export function filterPrompts(
  prompts,
  { search = '', tool = 'all', outcome = 'all', project = 'all', assignee = '' } = {},
) {
  const text = search.trim().toLowerCase();

  return prompts.filter((prompt) => {
    if (tool === NO_TOOL && prompt.tool) return false;
    if (tool !== 'all' && tool !== NO_TOOL && prompt.tool !== tool) return false;
    if (outcome !== 'all' && prompt.outcome !== outcome) return false;
    if (project !== 'all' && prompt.projectId !== project) return false;
    if (assignee && prompt.assigneeUserId !== assignee) return false;
    if (text) {
      const searchable = `${prompt.title} ${briefingOf(prompt)} ${prompt.note || ''} ${prompt.authorName || ''} ${prompt.projectName || ''}`.toLowerCase();
      if (!searchable.includes(text)) return false;
    }
    return true;
  });
}

// Sorts a copy of the list, so the original stays as it was.
// field is 'date' or 'title'. direction 'desc' is newest first (or Z to A), 'asc' is oldest first (or A to Z).
// It returns a new list and leaves the original as it was.
export function sortPrompts(prompts, field = 'date', direction = 'desc') {
  const time = (prompt) => (prompt.savedAt ? new Date(prompt.savedAt).getTime() : 0);
  const compare =
    field === 'title'
      ? (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })
      : (a, b) => time(a) - time(b);
  const sorted = [...prompts].sort(compare); // smallest first: oldest, or A to Z
  return direction === 'desc' ? sorted.reverse() : sorted;
}

// The small facts shown under a card title: project (all-projects page only), stage, type, outcome and author.
export function metaParts(entry, { showProject = false } = {}) {
  const parts = [];
  if (showProject && entry.projectName) parts.push(entry.projectName);
  parts.push(STAGES.find((stage) => stage.id === entry.status)?.label || entry.status);
  parts.push(entry.type === 'bug' ? 'Bug' : 'Feature');
  parts.push(entry.outcome ? OUTCOME_LABELS[entry.outcome] || entry.outcome : 'Outcome not recorded');
  parts.push(entry.authorName || 'Author unavailable');
  return parts;
}

// One record as Markdown, ready to paste into an AI tool or a document.
export function promptRecordMarkdown(entry) {
  const lines = [
    `# ${entry.title}`,
    '',
    `AI Tool: ${entry.tool || 'None'}`,
    `Outcome: ${entry.outcome ? OUTCOME_LABELS[entry.outcome] || entry.outcome : 'Not recorded'}`,
    '',
    briefingOf(entry) || 'No briefing saved.',
  ];
  if (entry.note) lines.push('', '## Outcome note', entry.note);
  return `${lines.join('\n')}\n`;
}

export function outcomeOptions(byOutcome = {}) {
  return [
    { value: 'all', label: 'All outcomes' },
    ...Object.entries(OUTCOME_LABELS).map(([value, label]) => ({
      value,
      label: `${label}${byOutcome[value] ? ` (${byOutcome[value]})` : ''}`,
    })),
  ];
}

// The choices for the tool dropdown, made from the counts the server sends ({ Claude: 2, none: 1 }).
export function toolOptions(byTool) {
  const options = Object.keys(byTool)
    .filter((key) => key !== NO_TOOL)
    .sort()
    .map((key) => ({ value: key, label: `${key} (${byTool[key]})` }));
  if (byTool[NO_TOOL]) options.push({ value: NO_TOOL, label: `No tool set (${byTool[NO_TOOL]})` });
  return [{ value: 'all', label: 'All tools' }, ...options];
}

// The choices for the project dropdown: only the projects that have a prompt, with how many.
export function projectOptions(projects, prompts) {
  const counts = {};
  prompts.forEach((prompt) => {
    counts[prompt.projectId] = (counts[prompt.projectId] || 0) + 1;
  });
  const options = projects
    .filter((project) => counts[project.id])
    .map((project) => ({ value: project.id, label: `${project.name} (${counts[project.id]})` }));
  return [{ value: 'all', label: 'All projects' }, ...options];
}