// client/src/utils/promptView.js
// How the Prompt Library picks which prompts to show: search and the AI tool filter.
// Plain functions with no React in them, so they are easy to test (same idea as projectView.js).

// The value used for prompts where no AI tool was chosen.
export const NO_TOOL = 'none';

// Returns the prompts that match the search text (in the task title or the prompt text) and the tool.
// tool is 'all', NO_TOOL, or the name of a tool such as 'Claude'.
export function filterPrompts(prompts, { search = '', tool = 'all' } = {}) {
  const text = search.trim().toLowerCase();

  return prompts.filter((prompt) => {
    if (tool === NO_TOOL && prompt.tool) return false;
    if (tool !== 'all' && tool !== NO_TOOL && prompt.tool !== tool) return false;
    if (text && !prompt.title.toLowerCase().includes(text) && !prompt.context.toLowerCase().includes(text)) {
      return false;
    }
    return true;
  });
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