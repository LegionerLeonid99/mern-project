import { EMPTY_FILTERS, TASK_PRIORITIES, memberEmail } from '../../utils/kanban.js';
import { hasTaskFilters } from '../../utils/taskFilters.js';
const control =
  'min-h-11 rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-sm';
export default function TaskFilters({ filters, members = [], projects, onChange }) {
  const scope = projects ? 'project' : 'assignee';
  return (
    <fieldset
      role="search"
      aria-label="Find tasks"
      className={`task-filters mb-4 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-4 disabled:opacity-50 ${projects ? '' : 'task-filters-with-priority'}`}
    >
      <label className="min-w-0 text-xs text-[var(--text)]">
        Search task titles
        <input
          type="search"
          placeholder="Search titles…"
          value={filters.search}
          onChange={(event) => onChange({ ...filters, search: event.target.value })}
          className={`${control} mt-1 w-full text-[var(--text-h)]`}
        />
      </label>
      <label className="min-w-0 text-xs text-[var(--text)]">
        {projects ? 'Project' : 'Assignee'}
        <select
          value={filters[scope]}
          onChange={(event) => onChange({ ...filters, [scope]: event.target.value })}
          className={`${control} mt-1 block w-full min-w-0 text-[var(--text-h)]`}
        >
          <option value="*">{projects ? 'All projects' : 'All members'}</option>
          {!projects && <option value="">Unassigned</option>}
          {(projects ?? members).map((item) => (
            <option key={projects ? item.id : memberEmail(item)} value={projects ? item.id : memberEmail(item)}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0 text-xs text-[var(--text)]">
        Task type
        <select
          value={filters.type}
          onChange={(event) => onChange({ ...filters, type: event.target.value })}
          className={`${control} mt-1 block w-full min-w-0 text-[var(--text-h)]`}
        >
          <option value="all">All types</option>
          <option value="bug">Bug</option>
          <option value="feature">Feature</option>
        </select>
      </label>
      {!projects && (
        <label className="min-w-0 text-xs text-[var(--text)]">
          Priority
          <select
            value={filters.priority}
            onChange={(event) => onChange({ ...filters, priority: event.target.value })}
            className={`${control} mt-1 block w-full min-w-0 text-[var(--text-h)]`}
          >
            <option value="all">All priorities</option>
            {TASK_PRIORITIES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      )}
      <label className="min-w-0 text-xs text-[var(--text)]">
        Due date
        <select
          value={filters.due}
          onChange={(event) => onChange({ ...filters, due: event.target.value })}
          className={`${control} mt-1 block w-full min-w-0 text-[var(--text-h)]`}
        >
          <option value="all">All dates</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="soon">Due soon</option>
          <option value="undated">No due date</option>
        </select>
      </label>
      <button
        type="button"
        disabled={!hasTaskFilters(filters)}
        onClick={() => onChange(EMPTY_FILTERS)}
        className={`${control} whitespace-nowrap disabled:opacity-40`}
      >
        Clear filters
      </button>
    </fieldset>
  );
}
