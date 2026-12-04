// Tests for utils/taskFilters.js: whether any filter is active, and filtering and sorting
// tasks by title, assignee, project, type, priority and due state.
import { filterTasks, hasTaskFilters } from './taskFilters.js';

const NOW = new Date(2026, 11, 15);
const task = (over) => ({ title: 'Task', status: 'todo', ...over });
const members = [{ email: 'Ana@Example.com', name: 'Ana', userId: 'u1' }];
const titles = (list) => list.map((t) => t.title);

describe('hasTaskFilters', () => {
  test('is false for the default filters and for missing keys', () => {
    expect(hasTaskFilters({})).toBe(false);
    expect(hasTaskFilters({ search: '', assignee: '*', project: '*', type: 'all', due: 'all', priority: 'all' })).toBe(false);
  });

  test('is true as soon as one filter differs', () => {
    expect(hasTaskFilters({ search: 'x' })).toBe(true);
    expect(hasTaskFilters({ assignee: '' })).toBe(true);
    expect(hasTaskFilters({ type: 'bug' })).toBe(true);
    expect(hasTaskFilters({ due: 'overdue' })).toBe(true);
  });
});

describe('filterTasks', () => {
  const tasks = [
    task({ title: 'Fix login bug', type: 'bug', priority: 'high', assigneeUserId: 'ana@example.com', projectId: 'p1', dueDate: '2026-12-10' }),
    task({ title: 'Write report', type: 'feature', priority: 'low', assigneeUserId: null, projectId: 'p2', dueDate: '2026-12-15' }),
    task({ title: 'Plan demo', type: 'feature', priority: 'medium', assigneeUserId: 'ben@example.com', projectId: 'p1', dueDate: null }),
    task({ title: 'Archive docs', status: 'done', dueDate: '2026-12-01', projectId: 'p2' }),
  ];
  const run = (filters) => filterTasks(tasks, filters, NOW, members);

  test('no filters keeps everything, earliest due date first, undated last', () => {
    expect(titles(run({}))).toEqual(['Archive docs', 'Fix login bug', 'Write report', 'Plan demo']);
  });

  test('search ignores case and surrounding spaces', () => {
    expect(titles(run({ search: '  LOGIN ' }))).toEqual(['Fix login bug']);
  });

  test('assignee: a person (by email, any case), nobody, or everyone', () => {
    expect(titles(run({ assignee: 'ANA@example.com' }))).toEqual(['Fix login bug']);
    expect(titles(run({ assignee: 'ben@example.com' }))).toEqual(['Plan demo']);
    expect(titles(run({ assignee: '' }))).toEqual(['Archive docs', 'Write report']);
    expect(run({ assignee: '*' })).toHaveLength(4);
  });

  test('project, type and priority', () => {
    expect(titles(run({ project: 'p2' }))).toEqual(['Archive docs', 'Write report']);
    expect(titles(run({ type: 'bug' }))).toEqual(['Fix login bug']);
    expect(titles(run({ priority: 'low' }))).toEqual(['Write report']);
  });

  test('due: overdue, today, undated', () => {
    expect(titles(run({ due: 'overdue' }))).toEqual(['Fix login bug']);
    expect(titles(run({ due: 'today' }))).toEqual(['Write report']);
    expect(titles(run({ due: 'undated' }))).toEqual(['Plan demo']);
    expect(titles(run({ due: 'done' }))).toEqual(['Archive docs']);
  });

  test('the older "overdue" switch still works', () => {
    expect(titles(run({ overdue: true }))).toEqual(['Fix login bug']);
  });

  test('filters combine (all must match)', () => {
    expect(titles(run({ project: 'p1', type: 'feature' }))).toEqual(['Plan demo']);
    expect(run({ project: 'p1', type: 'bug', priority: 'low' })).toEqual([]);
  });

  test('does not change the original list order', () => {
    const copy = [...tasks];
    run({});
    expect(tasks).toEqual(copy);
  });
});
