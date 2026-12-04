// client/src/components/PromptFilterBar.jsx
// The search, filter and sort bar of the Prompt Library. It looks like the one on the Tasks pages:
// one bar with the search box, the chosen filters as small chips, a "+ Filter" menu, and the sort on the right.
// The page puts it inside the grey strip at the top of the list panel (like TaskWorkspace does).
// It keeps no data of its own except whether the menu is open. The page holds the values and gets changes back.

import { useEffect, useRef, useState } from 'react';

const focusRing = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]';
const barButton = `flex min-h-9 items-center justify-center text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`;
const iconProps = {
  viewBox: '0 0 24 24',
  width: 15,
  height: 15,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

// "Claude (2)" becomes "Claude". The counts are good in the menu, but they would be wrong in a chip.
const plainLabel = (label) => label.replace(/ \(\d+\)$/, '');

// noun and idPrefix let other pages reuse the bar (the Task Archive uses 'archived tasks' and 'archive').
// groups: the menu, like [{ key: 'tool', label: 'AI tool', options: [{ value, label }] }]
// filters: the chosen value for each group key, like { tool: 'Claude' } (empty or missing means not chosen)
export default function PromptFilterBar({
  search,
  onSearch,
  searchLabel,
  noun = 'prompts',
  idPrefix = 'prompt',
  groups,
  filters,
  onFilter,
  onClear,
  sortFields,
  sortBy,
  onSortBy,
  sortDir,
  onSortDir,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);

  // The menu closes with Escape (the focus goes back to its button) or a click outside it.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', closeOnClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  // The filters that are on, with the option they point to (a chip each).
  const chips = groups
    .map((group) => ({ group, option: group.options.find((option) => option.value === filters[group.key]) }))
    .filter((chip) => chip.option);
  const hasAnything = chips.length > 0 || search.length > 0;

  // Choosing the option that is already chosen takes the filter off again.
  const pick = (group, option) => {
    onFilter(group.key, filters[group.key] === option.value ? '' : option.value);
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-stretch rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[var(--accent)]">
        {/* The chips and the search box */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 px-2 py-1">
          {chips.map(({ group, option }) => (
            <span
              key={group.key}
              className="inline-flex items-stretch overflow-hidden rounded-sm border border-[var(--border)] bg-[var(--code-bg)] text-xs"
            >
              <span className="flex items-center border-r border-[var(--border)] bg-[var(--social-bg)] px-2 py-0.5 font-medium text-[var(--text)]">
                {group.label}
              </span>
              <span className="inline-flex items-center gap-1 py-0.5 pr-0.5 pl-2 font-medium text-[var(--text-h)]">
                {plainLabel(option.label)}
                <button
                  type="button"
                  onClick={() => onFilter(group.key, '')}
                  aria-label={`Remove ${group.label} filter: ${plainLabel(option.label)}`}
                  className={`flex h-6 w-6 items-center justify-center rounded-sm text-sm leading-none text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                >
                  ×
                </button>
              </span>
            </span>
          ))}
          <label htmlFor={`${idPrefix}-search`} className="sr-only">
            {searchLabel}
          </label>
          <input
            id={`${idPrefix}-search`}
            type="text"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={chips.length > 0 ? 'Search or add filter…' : `Search or filter ${noun}…`}
            className="min-h-7 min-w-20 flex-1 bg-transparent px-1 text-xs text-[var(--text-h)] placeholder:text-[var(--text)] focus:outline-none sm:min-w-36"
          />
        </div>

        {/* The "+ Filter" menu */}
        <div ref={menuRef} className="relative flex shrink-0 items-stretch border-l border-[var(--border)]">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Add filter"
            className={`${barButton} gap-1 px-2.5 text-xs font-medium`}
          >
            <span aria-hidden="true">+</span>
            <span className="hidden sm:inline">Filter</span>
          </button>
          {menuOpen && (
            <div
              role="menu"
              aria-label="Add filter"
              className="absolute top-full right-0 z-20 mt-1.5 max-h-72 w-60 max-w-[calc(100vw-3rem)] overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-[var(--shadow)]"
            >
              {groups.map((group) => (
                <div key={group.key} className="border-b border-[var(--border)] py-1 last:border-b-0">
                  <p className="m-0 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                    {group.label}
                  </p>
                  {group.options.map((option) => {
                    const chosen = filters[group.key] === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={chosen}
                        onClick={() => pick(group, option)}
                        className={`flex min-h-8 w-full items-center justify-between gap-2 px-3 py-1 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
                      >
                        <span className="min-w-0 break-words">{option.label}</span>
                        {chosen && <span aria-hidden="true">✓</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Clear everything (only when there is something to clear) */}
        {hasAnything && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search and filters"
            title="Clear search and filters"
            className={`${barButton} w-9 shrink-0 border-l border-[var(--border)]`}
          >
            <svg {...iconProps}>
              <circle cx="12" cy="12" r="9" />
              <path d="m15 9-6 6M9 9l6 6" />
            </svg>
          </button>
        )}

        {/* Only a picture: the list changes while typing, so there is nothing to press */}
        <span className="flex w-9 shrink-0 items-center justify-center rounded-r-sm border-l border-[var(--border)] text-[var(--text)]">
          <svg {...iconProps}>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </span>
      </div>

      {/* Sort: what to sort by, and the direction */}
      <div className="flex shrink-0 items-stretch overflow-hidden rounded-sm border border-[var(--border-strong)] bg-[var(--bg)]">
        <label htmlFor={`${idPrefix}-sort`} className="sr-only">
          Sort {noun} by
        </label>
        <select
          id={`${idPrefix}-sort`}
          value={sortBy}
          onChange={(event) => onSortBy(event.target.value)}
          className={`min-h-9 flex-1 bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-h)] ${focusRing}`}
        >
          {sortFields.map((field) => (
            <option key={field.value} value={field.value}>
              {field.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onSortDir(sortDir === 'desc' ? 'asc' : 'desc')}
          aria-label={sortDir === 'desc' ? 'Sorted descending, switch to ascending' : 'Sorted ascending, switch to descending'}
          title={sortDir === 'desc' ? 'Sorted descending' : 'Sorted ascending'}
          className={`${barButton} w-9 border-l border-[var(--border)]`}
        >
          {sortDir === 'desc' ? (
            <svg {...iconProps}>
              <path d="M11 5h10M11 9h7M11 13h4" />
              <path d="m3 17 3 3 3-3M6 4v16" />
            </svg>
          ) : (
            <svg {...iconProps}>
              <path d="M11 5h4M11 9h7M11 13h10" />
              <path d="m3 7 3-3 3 3M6 4v16" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}