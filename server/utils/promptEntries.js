// server/utils/promptEntries.js
// Turns Kanban tasks and saved prompt records into Prompt Library entries.
// Tasks with real legacy context and no saved records remain visible as context-only entries.
// These are plain functions (no database), so they are easy to unit test.

// A line that is only a Markdown heading, like "## Background". New tasks start with four of
// these (the template), so a task whose context is only headings has no prompt written yet.
const HEADING_LINE = /^\s*#{1,6}\s.*$/gm;

// True when the context has real text in it and is not just the empty template.
function hasRealContext(context) {
  if (typeof context !== 'string') return false;
  return context.replace(HEADING_LINE, '').trim().length > 0;
}

// When the prompt was last saved. Older tasks may not have contextUpdatedAt, so we fall back.
function savedTime(item) {
  const date = item.savedAt || item.createdAt || item.contextUpdatedAt || item.updatedAt;
  return date ? new Date(date).getTime() : 0;
}

function taskFields(task) {
  return {
      taskId: String(task._id),
      projectId: String(task.projectId),
      title: task.title,
      description: task.description || '',
      status: task.status,
      type: task.type,
      assigneeUserId: task.assigneeUserId || null,
  };
}

// One entry per saved record. A task contributes one context-only entry only when it has no records.
function buildPromptEntries(tasks, records = []) {
  const tasksById = new Map(tasks.map((task) => [String(task._id), task]));
  const recordsByTask = new Map();
  const entries = [];

  records.forEach((record) => {
    const task = tasksById.get(String(record.taskId));
    if (!task || String(record.projectId) !== String(task.projectId)) return;
    const taskId = String(task._id);
    recordsByTask.set(taskId, (recordsByTask.get(taskId) || 0) + 1);
    entries.push({
      entryId: String(record._id),
      kind: 'record',
      recordId: String(record._id),
      ...taskFields(task),
      contextSnapshot: record.contextSnapshot || '',
      prompt: record.prompt,
      tool: record.tool || null,
      outcome: record.outcome,
      note: record.note || '',
      authorName: record.authorName || 'Unknown author',
      savedAt: record.createdAt || record.updatedAt || null,
    });
  });

  tasks.forEach((task) => {
    const taskId = String(task._id);
    if (recordsByTask.has(taskId) || !hasRealContext(task.context)) return;
    entries.push({
      entryId: `context:${taskId}`,
      kind: 'context_only',
      recordId: null,
      ...taskFields(task),
      contextSnapshot: task.context,
      prompt: '',
      tool: task.contextTool || null,
      outcome: null,
      note: '',
      authorName: null,
      savedAt: task.contextUpdatedAt || task.updatedAt || task.createdAt || null,
    });
  });

  return entries.sort((a, b) => savedTime(b) - savedTime(a));
}

// How many prompts each AI tool has. Prompts with no tool chosen are counted under "none".
function countByTool(prompts) {
  const byTool = {};
  prompts.forEach((prompt) => {
    const key = prompt.tool || 'none';
    byTool[key] = (byTool[key] || 0) + 1;
  });
  return byTool;
}

function countByOutcome(prompts) {
  const byOutcome = {};
  prompts.forEach((prompt) => {
    const key = prompt.outcome || 'none';
    byOutcome[key] = (byOutcome[key] || 0) + 1;
  });
  return byOutcome;
}

function promptStats(tasks, prompts) {
  return {
    totalTasks: tasks.length,
    withPrompts: new Set(prompts.map(({ taskId }) => taskId)).size,
    totalEntries: prompts.length,
    byTool: countByTool(prompts),
    byOutcome: countByOutcome(prompts),
  };
}

// The prompts of ONE project plus the numbers shown at the top of the page.
function summarisePrompts(tasks, records = []) {
  const prompts = buildPromptEntries(tasks, records);
  return { prompts, stats: promptStats(tasks, prompts) };
}

// The prompts of ALL the projects the user is in. Each prompt also gets the name of its project
// (an archived project is marked, so it is not confused with an active one with the same name).
// Tasks of projects that are not in the list are ignored, so a wrong task can never leak in.
function summariseAllPrompts(projects, tasks, records = []) {
  const labels = new Map(
    projects.map((project) => [String(project._id), project.archived ? `${project.name} (archived)` : project.name])
  );
  const ownTasks = tasks.filter((task) => labels.has(String(task.projectId)));
  const ownTaskIds = new Set(ownTasks.map((task) => String(task._id)));
  const ownRecords = records.filter((record) =>
    labels.has(String(record.projectId)) && ownTaskIds.has(String(record.taskId)),
  );
  const prompts = buildPromptEntries(ownTasks, ownRecords)
    .map((prompt) => ({ ...prompt, projectName: labels.get(prompt.projectId) }));

  return {
    prompts,
    stats: promptStats(ownTasks, prompts),
    projects: [...labels].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

module.exports = { hasRealContext, buildPromptEntries, summarisePrompts, summariseAllPrompts };
