import { useCallback, useEffect, useId, useState, useRef } from 'react';
import { DASHBOARD_COLORS } from './dashboardColors';
import { fetchRecentActivity } from '../../api/dashboard';
import { activityPhrase, activityMeta } from '../../utils/activityFeed';
import { ClockIcon } from './dashboardIcons';

/**
 * "Recent activity" timeline from GET /api/dashboard/activity (phrasing shared with
 * Activity.jsx via activityFeed.js). Capped at MAX_ROWS rows; paging belongs behind
 * "All activity".
 *
 * Refreshes on taskschange/projectschange (same-tab changes), on sessionchange, and on
 * a POLL_INTERVAL_MS timer, since there is no push layer to deliver another session's
 * activity.
 *
 * The list always takes MAX_ROWS rows of height (loading, error, full, partial or
 * empty, either scope). Fillers repeat a real row's structure with hidden text, and
 * real rows truncate with an ellipsis instead of wrapping, so heights cannot drift.
 */
const MAX_ROWS = 5;
// Poll interval for activity from other sessions or accounts.
const POLL_INTERVAL_MS = 20000;

const SCOPE_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'me', label: 'Just me' },
];

/**
 * Custom dropdown in place of a native <select>, whose open list and highlight are
 * drawn by the OS and cannot be themed.
 */
function ActivityScopeDropdown({ scope, onChange }) {
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedIndex = Math.max(
    0,
    SCOPE_OPTIONS.findIndex((o) => o.value === scope)
  );
  const current = SCOPE_OPTIONS[selectedIndex] || SCOPE_OPTIONS[0];

  const openAndFocus = (index = selectedIndex) => {
    setOpen(true);
    requestAnimationFrame(() => {
      optionRefs.current[index]?.focus();
    });
  };

  const handleTriggerKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'Down') {
      event.preventDefault();
      openAndFocus(selectedIndex);
    } else if (event.key === 'ArrowUp' || event.key === 'Up') {
      event.preventDefault();
      openAndFocus(SCOPE_OPTIONS.length - 1);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const handleOptionKeyDown = (event, index, opt) => {
    if (event.key === 'ArrowDown' || event.key === 'Down') {
      event.preventDefault();
      optionRefs.current[(index + 1) % SCOPE_OPTIONS.length]?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'Up') {
      event.preventDefault();
      optionRefs.current[(index - 1 + SCOPE_OPTIONS.length) % SCOPE_OPTIONS.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      optionRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      optionRefs.current[SCOPE_OPTIONS.length - 1]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onChange(opt.value);
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) setOpen(false);
          else openAndFocus(selectedIndex);
        }}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label="Filter activity by who"
        className="flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        {current.label}
        <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Activity scope"
          className="absolute top-[110%] right-0 z-10 m-0 min-w-[120px] list-none rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1 shadow-[var(--shadow)]"
        >
          {SCOPE_OPTIONS.map((opt, index) => (
            <li
              key={opt.value}
              ref={(el) => {
                optionRefs.current[index] = el;
              }}
              role="option"
              tabIndex={opt.value === scope ? 0 : -1}
              aria-selected={opt.value === scope}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              onKeyDown={(event) => handleOptionKeyDown(event, index, opt)}
              className={`cursor-pointer rounded-[5px] px-2.5 py-[7px] text-[12.5px] font-semibold hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
                opt.value === scope ? 'bg-[var(--accent-bg)] text-[var(--accent)]' : 'bg-transparent text-[var(--text)]'
              }`}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RecentActivity({ onSeeAllClick }) {
  const [scope, setScope] = useState('everyone');
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [entries, setEntries] = useState([]);

  const load = useCallback(() => {
    fetchRecentActivity(30)
      .then((data) => {
        setEntries(data);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('taskschange', load);
    window.addEventListener('projectschange', load);
    window.addEventListener('sessionchange', load);
    const pollId = window.setInterval(load, POLL_INTERVAL_MS);
    return () => {
      window.removeEventListener('taskschange', load);
      window.removeEventListener('projectschange', load);
      window.removeEventListener('sessionchange', load);
      window.clearInterval(pollId);
    };
  }, [load]);

  const scoped = scope === 'everyone' ? entries : entries.filter((entry) => entry.mine);
  const items = scoped.slice(0, MAX_ROWS).map((entry) => ({ ...activityPhrase(entry), meta: activityMeta(entry) }));

  const isLoading = status === 'loading';
  const isError = status === 'error';
  const isTrulyEmpty = !isLoading && !isError && items.length === 0;

  // Filler row: a real row's markup with hidden content, so the height always matches.
  function FillerRow({ isLast }) {
    return (
      <div aria-hidden="true" className="invisible flex gap-3">
        <div className="flex flex-none flex-col items-center">
          <span className="mt-[5px] size-2 flex-none rounded-full" />
          {!isLast && <span className="mt-0.5 w-px flex-1" />}
        </div>
        <div className="min-w-0 pb-[18px]">
          <p className="m-0 text-[13.5px] leading-[1.4]">Placeholder activity line</p>
          <p className="m-0 mt-[3px] text-xs">Placeholder meta</p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Recent activity" className="flex flex-auto flex-col rounded-[10px] border border-t-[3px] border-[var(--border)] border-t-[var(--accent)] bg-[var(--bg)] px-5 pt-5 pb-[18px]">
      <div className="mb-[18px] flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-base font-bold text-[var(--text-h)]">Recent activity</h2>
          <p className="m-0 mt-0.5 text-[12.5px] text-[var(--text)]">What's happening across your projects</p>
        </div>
        <ActivityScopeDropdown scope={scope} onChange={setScope} />
      </div>

      {isTrulyEmpty ? (
        // Filler stack sets the height; the message is centred over it.
        <div className="relative">
          {Array.from({ length: MAX_ROWS }).map((_, index) => (
            <FillerRow key={`empty-filler-${index}`} isLast={index === MAX_ROWS - 1} />
          ))}
          <div
            role="status"
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center"
          >
            <span className="mb-0.5 flex size-10 items-center justify-center rounded-full bg-[var(--accent-bg)]">
              <ClockIcon size={18} color={DASHBOARD_COLORS.accentGreen} />
            </span>
            <p className="m-0 text-sm font-bold text-[var(--text-h)]">Nothing here yet</p>
            <p className="m-0 text-[12.5px] text-[var(--text)]">
              {scope === 'everyone' ? 'Activity across your projects will show up here.' : "You haven't done anything yet."}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col">
          {Array.from({ length: MAX_ROWS }).map((_, index) => {
            const isLast = index === MAX_ROWS - 1;

            // Only the first slot carries the loading/error message; the rest are fillers.
            if (isLoading || isError) {
              if (index !== 0) return <FillerRow key={`status-filler-${index}`} isLast={isLast} />;
              return (
                <div key="status-slot" className="flex min-h-11 items-center">
                  <p role={isError ? 'alert' : 'status'} className="m-0 text-[13px] text-[var(--text)]">
                    {isError ? (
                      <>
                        Couldn't load activity.{' '}
                        <button
                          type="button"
                          onClick={load}
                          className="cursor-pointer p-0 text-[13px] font-semibold text-[var(--accent)]"
                        >
                          Try again
                        </button>
                      </>
                    ) : (
                      'Loading activity…'
                    )}
                  </p>
                </div>
              );
            }

            const item = items[index];
            if (!item) return <FillerRow key={`filler-${index}`} isLast={isLast} />;
            return (
              <div key={index} className="flex gap-3">
                <div className="flex flex-none flex-col items-center">
                  <span className="mt-[5px] size-2 flex-none rounded-full bg-[var(--accent)]" />
                  {/* No connector line under the last row — nothing below it to connect to. */}
                  {!isLast && items[index + 1] && (
                    <span className="mt-0.5 w-px flex-1 bg-[var(--border)]" />
                  )}
                </div>
                <div className="min-w-0 pb-[18px]">
                  <p className="m-0 truncate text-[13.5px] leading-[1.4] text-[var(--text-h)]">
                    <span className="font-bold">{item.actor}</span>
                    {item.text}
                    {item.bold && <span className="font-bold">{item.bold}</span>}
                    {item.suffix}
                  </p>
                  <p className="m-0 mt-[3px] text-xs text-[var(--text)]">{item.meta}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <a
        href="#activity"
        aria-label="See all activity"
        onClick={onSeeAllClick}
        className="mt-auto block pt-5 text-[12.5px] font-bold text-[var(--accent)]"
      >
        All activity →
      </a>
    </section>
  );
}