// server/utils/promptEntries.js
// Turns Kanban tasks and saved prompt records into Prompt Library entries.
// Prompt records are the sole source; task fields only provide card metadata.
// These are plain functions (no database), so they are easy to unit test.

// A line that is only a Markdown heading, like "## Background". New tasks start with four of
// these (the template), so a task whose context is only headings has no prompt written yet.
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
// authorId is kept so the routes can work out who may delete the record (its author or the project owner).
function buildPromptEntries(tasks, records = []) {
  const tasksById = new Map(tasks.map((task) => [String(task._id), task]));
  const entries = [];

  records.forEach((record) => {
    const task = tasksById.get(String(record.taskId));
    if (!task || String(record.projectId) !== String(task.projectId)) return;
    entries.push({
      entryId: String(record._id),
      kind: 'record',
      recordId: String(record._id),
      ...taskFields(task),
      briefing: record.briefing || '',
      contextSnapshot: record.briefing || '',
      prompt: '',
      tool: record.tool || null,
      outcome: record.outcome || null,
      note: record.note || '',
      authorId: record.authorId || null,
      authorName: record.authorName || 'Unknown author',
      savedAt: record.createdAt || record.updatedAt || null,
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

module.exports = { buildPromptEntries, summarisePrompts, summariseAllPrompts };