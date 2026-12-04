import { useId, useState } from 'react';
import { ChevronIcon } from './kanbanIcons.jsx';
import { EMPTY_FILTERS, TASK_PRIORITIES, memberEmail } from '../../utils/kanban.js';
import { hasTaskFilters } from '../../utils/taskFilters.js';

const control = 'kanban-field px-3 text-[13px] leading-normal';
const filterLabel =
  'flex min-w-0 flex-col gap-3 text-[11px] leading-none text-[var(--text)] sm:gap-2.5';
const filterControl = `${control} kanban-form-control w-full min-w-0`;

function FilterFields({
  filters,
  members,
  projects,
  onChange,
  includeSearch = true,
  searchInputRef,
  allowShortcuts = false,
}) {
  const scope = projects ? 'project' : 'assignee';
  return (
    <>
      {includeSearch && (
        <label className={filterLabel}>
          Search task titles
          <div className="relative">
            <input
              ref={searchInputRef}
              type="search"
              aria-keyshortcuts={allowShortcuts ? '/' : undefined}
              placeholder="Search titles…"
              value={filters.search}
              onChange={(event) => onChange({ ...filters, search: event.target.value })}
              className={`${filterControl} ${allowShortcuts && !filters.search ? 'pr-8' : ''}`}
            />
            {allowShortcuts && !filters.search && (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-sm border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
              >
                /
              </kbd>
            )}
          </div>
        </label>
      )}
      <label className={filterLabel}>
        {projects ? 'Project' : 'Assignee'}
        <select
          value={filters[scope]}
          onChange={(event) => onChange({ ...filters, [scope]: event.target.value })}
          className={filterControl}
        >
          <option value="*">{projects ? 'All projects' : 'All members'}</option>
          {!projects && <option value="">Unassigned</option>}
          {(projects ?? members).map((item) => (
            <option
              key={projects ? item.id : memberEmail(item)}
              value={projects ? item.id : memberEmail(item)}
            >
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className={filterLabel}>
        Task type
        <select
          value={filters.type}
          onChange={(event) => onChange({ ...filters, type: event.target.value })}
          className={filterControl}
        >
          <option value="all">All types</option>
          <option value="bug">Bug</option>
          <option value="feature">Feature</option>
        </select>
      </label>
      <label className={filterLabel}>
        Priority
        <select
          value={filters.priority}
          onChange={(event) => onChange({ ...filters, priority: event.target.value })}
          className={filterControl}
        >
          <option value="all">All priorities</option>
          {TASK_PRIORITIES.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={filterLabel}>
        Due date
        <select
          value={filters.due}
          onChange={(event) => onChange({ ...filters, due: event.target.value })}
          className={filterControl}
        >
          <option value="all">All dates</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="soon">Due soon</option>
          <option value="undated">No due date</option>
        </select>
      </label>
    </>
  );
}

function activeChips(filters, members, projects) {
  const member = members.find((item) => memberEmail(item) === filters.assignee);
  const project = projects?.find((item) => item.id === filters.project);
  return [
    filters.assignee !== '*' && {
      key: 'assignee',
      label: filters.assignee === '' ? 'Unassigned' : member?.name || 'Assignee',
    },
    filters.project !== '*' && { key: 'project', label: project?.name || 'Project' },
    filters.type !== 'all' && { key: 'type', label: filters.type === 'bug' ? 'Bug' : 'Feature' },
    filters.priority !== 'all' && {
      key: 'priority',
      label: TASK_PRIORITIES.find(({ id }) => id === filters.priority)?.label || 'Priority',
    },
    filters.due !== 'all' && {
      key: 'due',
      label: { overdue: 'Overdue', today: 'Due today', soon: 'Due soon', undated: 'No due date' }[
        filters.due
      ],
    },
  ].filter(Boolean);
}

export default function TaskFilters({
  filters,
  members = [],
  projects,
  onChange,
  compactSpacing = false,
  searchInputRef,
  mobileSearchInputRef,
  allowShortcuts = false,
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const chips = activeChips(filters, members, projects);
  const bottomSpacing = compactSpacing ? 'mb-3 sm:mb-2' : 'mb-4';
  return (
    <div className="task-filters-container">
      <section
        aria-label="Find tasks"
        className={`task-filters-compact ${bottomSpacing} space-y-3`}
      >
        <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--code-bg)]">
          <div className="flex h-11 items-center gap-3 px-3 py-0">
            <h2 className="!m-0 !text-[11px] !font-semibold uppercase !tracking-[0.6px] !leading-normal">
              Filters
            </h2>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((value) => !value)}
              className="kanban-button ml-auto gap-2 px-2 font-medium text-[var(--text-h)]"
            >
              {expanded ? 'Hide' : 'Edit filters'}
              <ChevronIcon size={16} className={expanded ? 'rotate-180' : ''} />
            </button>
          </div>
          <div
            id={panelId}
            hidden={!expanded}
            className="space-y-3 border-t border-[var(--border)] p-3"
          >
            <FilterFields
              filters={filters}
              members={members}
              projects={projects}
              onChange={onChange}
              includeSearch={false}
            />
          </div>
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => onChange({ ...filters, [chip.key]: EMPTY_FILTERS[chip.key] })}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--code-bg)] px-2.5 text-xs text-[var(--text-h)]"
              >
                {chip.label}
                <span aria-hidden="true">×</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => onChange({ ...EMPTY_FILTERS, search: filters.search })}
              className="min-h-8 px-2 text-xs font-medium text-[var(--accent)]"
            >
              Clear filters
            </button>
          </div>
        )}
        <input
          ref={mobileSearchInputRef}
          aria-label="Search task titles"
          aria-keyshortcuts={allowShortcuts ? '/' : undefined}
          type="search"
          placeholder="Search tasks…"
          value={filters.search}
          onChange={(event) => onChange({ ...filters, search: event.target.value })}
          className={`${control} kanban-form-control w-full`}
        />
      </section>
      <fieldset
        role="search"
        aria-label="Find tasks"
        className={`task-filters ${bottomSpacing} min-w-0 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5 disabled:opacity-50`}
      >
        <FilterFields
          filters={filters}
          members={members}
          projects={projects}
          onChange={onChange}
          searchInputRef={searchInputRef}
          allowShortcuts={allowShortcuts}
        />
        <button
          type="button"
          disabled={!hasTaskFilters(filters)}
          aria-keyshortcuts={allowShortcuts ? 'x' : undefined}
          title={allowShortcuts ? 'Clear filters (X)' : undefined}
          onClick={() => onChange(EMPTY_FILTERS)}
          className={`${control} whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--code-bg)] disabled:opacity-40`}
        >
          Clear filters
        </button>
      </fieldset>
    </div>
  );
}
