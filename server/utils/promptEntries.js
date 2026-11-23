// server/utils/promptEntries.js
// Turns Kanban tasks into the entries of the Prompt Library (one project, or all of the user's projects).
// A prompt is not a separate thing in the database: it is the "Context / AI Briefing" text
// that Fontaine's task already saves (context, contextTool, contextUpdatedAt).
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
function savedTime(task) {
  const date = task.contextUpdatedAt || task.updatedAt || task.createdAt;
  return date ? new Date(date).getTime() : 0;
}

// Only the tasks that have a real prompt, newest first, in the shape the React page uses.
function buildPromptEntries(tasks) {
  return tasks
    .filter((task) => hasRealContext(task.context))
    .sort((a, b) => savedTime(b) - savedTime(a))
    .map((task) => ({
      taskId: String(task._id),
      projectId: String(task.projectId),
      title: task.title,
      description: task.description || '',
      status: task.status,
      type: task.type,
      assigneeUserId: task.assigneeUserId || null,
      tool: task.contextTool || null,
      context: task.context,
      updatedAt: task.contextUpdatedAt || task.updatedAt || task.createdAt || null,
    }));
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

// The prompts of ONE project plus the numbers shown at the top of the page.
function summarisePrompts(tasks) {
  const prompts = buildPromptEntries(tasks);
  return { prompts, stats: { totalTasks: tasks.length, withPrompts: prompts.length, byTool: countByTool(prompts) } };
}

// The prompts of ALL the projects the user is in. Each prompt also gets the name of its project
// (an archived project is marked, so it is not confused with an active one with the same name).
// Tasks of projects that are not in the list are ignored, so a wrong task can never leak in.
function summariseAllPrompts(projects, tasks) {
  const labels = new Map(
    projects.map((project) => [String(project._id), project.archived ? `${project.name} (archived)` : project.name])
  );
  const ownTasks = tasks.filter((task) => labels.has(String(task.projectId)));
  const prompts = buildPromptEntries(ownTasks).map((prompt) => ({ ...prompt, projectName: labels.get(prompt.projectId) }));

  return {
    prompts,
    stats: { totalTasks: ownTasks.length, withPrompts: prompts.length, byTool: countByTool(prompts) },
    projects: [...labels].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

module.exports = { hasRealContext, buildPromptEntries, summarisePrompts, summariseAllPrompts };