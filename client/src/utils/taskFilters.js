import { dateParts, deadlineState } from './deadline.js';
import { EMPTY_FILTERS } from './kanban.js';

export function hasTaskFilters(filters) {
  return Object.keys(EMPTY_FILTERS).some(
    (key) => (filters[key] ?? EMPTY_FILTERS[key]) !== EMPTY_FILTERS[key],
  );
}

export function isOverdue(task, now = new Date()) {
  return deadlineState(task, now) === 'overdue';
}

export function filterTasks(
  tasks,
  { search = '', assignee = '*', project = '*', type = 'all', priority = 'all', overdue = false, due = overdue ? 'overdue' : 'all' },
  now,
) {
  return tasks
    .filter(
      (task) =>
        task.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
        (assignee === '*' || (task.assigneeUserId || '') === assignee) &&
        (project === '*' || task.projectId === project) &&
        (type === 'all' || task.type === type) &&
        (priority === 'all' || task.priority === priority) &&
        (due === 'all' || (due === 'undated' ? !dateParts(task.dueDate) : deadlineState(task, now) === due)),
    )
    .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));
}
