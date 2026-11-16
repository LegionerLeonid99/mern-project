import { EMPTY_FILTERS } from '../../utils/kanban.js';
const control =
  'min-h-11 rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-sm';
export default function TaskFilters({ filters, members, onChange }) {
  const hasFilters =
    filters.search || filters.assignee !== '*' || filters.type !== 'all' || filters.overdue;
  return (
    <fieldset
      role="search"
      aria-label="Find tasks"
      className="task-filters mb-4 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-4 disabled:opacity-50"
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
        Assignee
        <select
          value={filters.assignee}
          onChange={(event) => onChange({ ...filters, assignee: event.target.value })}
          className={`${control} mt-1 block w-full min-w-0 text-[var(--text-h)]`}
        >
          <option value="*">All members</option>
          <option value="">Unassigned</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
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
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={filters.overdue}
          onChange={(event) => onChange({ ...filters, overdue: event.target.checked })}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Overdue only
      </label>
      <button
        type="button"
        disabled={!hasFilters}
        onClick={() => onChange(EMPTY_FILTERS)}
        className={`${control} whitespace-nowrap disabled:opacity-40`}
      >
        Clear filters
      </button>
    </fieldset>
  );
}
