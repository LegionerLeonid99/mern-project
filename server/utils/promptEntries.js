// server/utils/promptEntries.js
// Turns a project's Kanban tasks into the entries of the Prompt Library.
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
      title: task.title,
      description: task.description || '',
      status: task.status,
      type: task.type,
      tool: task.contextTool || null,
      context: task.context,
      updatedAt: task.contextUpdatedAt || task.updatedAt || task.createdAt || null,
    }));
}

// The entries plus the numbers shown at the top of the page.
// byTool counts the prompts per AI tool. Prompts with no tool chosen are counted under "none".
function summarisePrompts(tasks) {
  const prompts = buildPromptEntries(tasks);
  const byTool = {};
  prompts.forEach((prompt) => {
    const key = prompt.tool || 'none';
    byTool[key] = (byTool[key] || 0) + 1;
  });
  return { prompts, stats: { totalTasks: tasks.length, withPrompts: prompts.length, byTool } };
}

module.exports = { hasRealContext, buildPromptEntries, summarisePrompts };