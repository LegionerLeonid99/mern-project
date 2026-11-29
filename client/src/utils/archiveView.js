// client/src/utils/archiveView.js
// How the Task Archive page picks and orders the archived tasks: search, filters and sort.
// Plain functions with no React in them, so they are easy to test (same idea as promptView.js).

import { STAGES, TASK_PRIORITIES } from './kanban.js';
import { NO_TOOL } from './promptView.js';

// What the archive can be sorted by. The direction is chosen separately.
export const SORT_FIELDS = [
  { value: 'date', label: 'Date archived' },
  { value: 'title', label: 'Title' },
];

// Returns the tasks that match everything that was chosen. An empty value means "not filtered".
//   search    text in the title or description
//   type      'feature' or 'bug'
//   priority  'low', 'medium' or 'high'
//   tool      NO_TOOL, or the name of a tool such as 'Claude'
export function filterArchivedTasks(tasks, { search = '', type = '', priority = '', tool = '' } = {}) {
  const text = search.trim().toLowerCase();
  return tasks.filter((task) => {
    if (type && task.type !== type) return false;
    if (priority && task.priority !== priority) return false;
    if (tool === NO_TOOL && task.tool) return false;
    if (tool && tool !== NO_TOOL && task.tool !== tool) return false;
    if (text) {
      const searchable = `${task.title || ''} ${task.description || ''}`.toLowerCase();
      if (!searchable.includes(text)) return false;
    }
    return true;
  });
}

// Sorts a copy of the list. field is 'date' or 'title', direction 'desc' is newest first (or Z to A).
export function sortArchivedTasks(tasks, field = 'date', direction = 'desc') {
  const time = (task) => (task.archivedAt ? new Date(task.archivedAt).getTime() : 0);
  const compare =
    field === 'title'
      ? (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })
      : (a, b) => time(a) - time(b);
  const sorted = [...tasks].sort(compare);
  return direction === 'desc' ? sorted.reverse() : sorted;
}

// Counts how many tasks have each value of a field, like { bug: 2, feature: 5 }.
function countBy(tasks, valueOf) {
  const counts = {};
  tasks.forEach((task) => {
    const value = valueOf(task);
    counts[value] = (counts[value] || 0) + 1;
  });
  return counts;
}

// The "+ Filter" menu, made from the tasks that are there. A group with only one choice is left out,
// because filtering on it would change nothing.
export function archiveFilterGroups(tasks) {
  const types = countBy(tasks, (task) => (task.type === 'bug' ? 'bug' : 'feature'));
  const priorities = countBy(tasks, (task) => task.priority || '');
  const tools = countBy(tasks, (task) => task.tool || NO_TOOL);

  const groups = [
    {
      key: 'type',
      label: 'Type',
      options: Object.keys(types).sort().map((value) => ({
        value,
        label: `${value === 'bug' ? 'Bug' : 'Feature'} (${types[value]})`,
      })),
    },
    {
      key: 'priority',
      label: 'Priority',
      options: TASK_PRIORITIES.filter(({ id }) => priorities[id]).map(({ id, label }) => ({
        value: id,
        label: `${label} (${priorities[id]})`,
      })),
    },
    {
      key: 'tool',
      label: 'AI tool',
      options: [
        ...Object.keys(tools).filter((key) => key !== NO_TOOL).sort().map((key) => ({ value: key, label: `${key} (${tools[key]})` })),
        ...(tools[NO_TOOL] ? [{ value: NO_TOOL, label: `No tool set (${tools[NO_TOOL]})` }] : []),
      ],
    },
  ];
  return groups.filter((group) => group.options.length > 1);
}

// The small facts under a card title: the stage it was archived from, the type and the priority.
export function taskMetaParts(task) {
  const parts = [STAGES.find((stage) => stage.id === task.status)?.label || task.status];
  parts.push(task.type === 'bug' ? 'Bug' : 'Feature');
  const priority = TASK_PRIORITIES.find(({ id }) => id === task.priority)?.label;
  if (priority) parts.push(`${priority} priority`);
  return parts;
}