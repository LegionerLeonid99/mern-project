// client/src/utils/promptView.js
// How the Prompt Library picks which prompts to show: search, AI tool, project and "assigned to me".
// Plain functions with no React in them, so they are easy to test (same idea as projectView.js).

// The value used for prompts where no AI tool was chosen.
export const NO_TOOL = 'none';
export const OUTCOME_LABELS = {
  worked: 'Worked',
  partly: 'Partly',
  didnt_work: "Didn't work",
};

// Returns the prompts that match everything that was chosen:
//   search   text in the task title, the prompt text or the project name
//   tool     'all', NO_TOOL, or the name of a tool such as 'Claude'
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
      const searchable = `${prompt.title} ${prompt.contextSnapshot || ''} ${prompt.prompt || ''} ${prompt.note || ''} ${prompt.projectName || ''}`.toLowerCase();
      if (!searchable.includes(text)) return false;
    }
    return true;
  });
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

export function promptRecordMarkdown(entry) {
  const lines = [
    `# ${entry.title}`,
    '',
    '## Context',
    entry.contextSnapshot || 'No context saved.',
    '',
    '## Prompt',
    entry.prompt || 'Context only.',
    '',
    `AI Tool: ${entry.tool || 'None'}`,
    `Outcome: ${entry.outcome ? OUTCOME_LABELS[entry.outcome] || entry.outcome : 'Context only'}`,
  ];
  if (entry.note) lines.push('', '## Note', entry.note);
  return `${lines.join('\n')}\n`;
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
