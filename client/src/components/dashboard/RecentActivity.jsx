import { useCallback, useEffect, useId, useState, useRef } from 'react';
import { DASHBOARD_COLORS } from './dashboardColors';
import { fetchRecentActivity } from '../../api/dashboard';
import { activityPhrase, activityMeta } from '../../utils/activityFeed';
import { ClockIcon } from './dashboardIcons';

/**
 * "Recent Activity" user story (non-MVP). A GitLab-"Follow the latest
 * updates"-style timeline, adapted to Kanban events (task moves,
 * membership changes with roles) rather than Git semantics — the
 * wireframe deliberately rewords every item rather than copying GitLab's
 * activity feed verbatim. There's no comments model yet, so nothing here
 * can read "commented on" the way the original wireframe mock did.
 *
 * Stacked directly below ForYouSection in MainContent's left column, so
 * it fills that column's width rather than setting its own.
 *
 * Real data now: GET /api/dashboard/activity (see activityFeed.js for the
 * actor/text/bold/suffix/meta phrasing shared with Activity.jsx's full
 * page). Capped at MAX_ROWS rows per scope — paging past that belongs
 * behind "All activity", not in a card that grows.
 *
 * Refreshes on taskschange/projectschange (same-tab mutations) AND on a
 * POLL_INTERVAL_MS timer — this app has no websocket/push layer, so an
 * activity entry created by someone else's browser session (a different
 * account, or the same account in another tab) would otherwise never
 * reach an already-open dashboard until it's manually reloaded. The
 * timer is this card's only way to notice that kind of change.
 *
 * Always exactly MAX_ROWS rows' worth of height, whatever is being shown
 * (loading, an error, a full list, fewer real rows than MAX_ROWS, or none
 * at all) and whichever scope is picked ("Everyone" almost always has
 * more entries than "Just me", so switching scope used to visibly resize
 * this card). A filler row repeats a real row's exact structure with its
 * text hidden (`visibility: hidden`) rather than a guessed pixel height,
 * so it can't drift out of sync with how a real row actually renders —
 * same trick UpcomingCard uses. The one thing that had to change to make
 * this possible: a real row's text no longer wraps (it used to, since
 * rows had no fixed height to protect) — it truncates with an ellipsis
 * instead, same as every other truncated row on this dashboard.
 */
const MAX_ROWS = 5;
// How often to poll for activity from other sessions/accounts while this
// card is open — see the "Refreshes on" note above.
const POLL_INTERVAL_MS = 20000;

const SCOPE_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'me', label: 'Just me' },
];

/**
 * Custom dropdown replacing a native <select>. A native <select>'s open
 * list and its hover/selected highlight are drawn by the OS, not by
 * CSS — Chrome on Windows always shows its own grey highlight no matter
 * what color rules get written for <option>. Building the list
 * ourselves is the only way the light-green highlight actually shows
 * once it's open, not just on the closed box.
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
    <div ref={ref} style={{ position: 'relative' }}>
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
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 7, padding: '6px 10px', cursor: 'pointer' }}
      >
        {current.label}
        <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={DASHBOARD_COLORS.accentGreen} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Activity scope"
          style={{ position: 'absolute', top: '110%', right: 0, zIndex: 10, margin: 0, padding: 4, listStyle: 'none', background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 8, boxShadow: 'var(--shadow)', minWidth: 120 }}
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
              className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                padding: '7px 10px',
                borderRadius: 5,
                cursor: 'pointer',
                color: opt.value === scope ? DASHBOARD_COLORS.accentGreen : DASHBOARD_COLORS.textMuted,
                background: opt.value === scope ? 'var(--accent-bg)' : 'transparent',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent-bg)'; e.currentTarget.style.color = DASHBOARD_COLORS.accentGreen; }}
              onMouseLeave={(e) => {
                if (opt.value !== scope) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = DASHBOARD_COLORS.textMuted; }
              }}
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

  // A filler row: same markup as a real one, content hidden rather than
  // removed, so it reserves exactly the height a real row would take.
  function FillerRow({ isLast }) {
    return (
      <div aria-hidden="true" style={{ display: 'flex', gap: 12, visibility: 'hidden' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 5, flex: 'none' }} />
          {!isLast && <span style={{ flex: 1, width: 1, marginTop: 2 }} />}
        </div>
        <div style={{ paddingBottom: 18, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.4 }}>Placeholder activity line</p>
          <p style={{ margin: '3px 0 0', fontSize: 12 }}>Placeholder meta</p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Recent activity" style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '20px 20px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Recent activity</h2>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>What's happening across your projects</p>
        </div>
        <ActivityScopeDropdown scope={scope} onChange={setScope} />
      </div>

      {isTrulyEmpty ? (
        // Same MAX_ROWS-filler-row stack used below, so this block is
        // exactly as tall as a full list would be — the message just sits
        // centered on top of it instead of replacing it.
        <div style={{ position: 'relative' }}>
          {Array.from({ length: MAX_ROWS }).map((_, index) => (
            <FillerRow key={`empty-filler-${index}`} isLast={index === MAX_ROWS - 1} />
          ))}
          <div
            role="status"
            style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, textAlign: 'center' }}
          >
            <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
              <ClockIcon size={18} color={DASHBOARD_COLORS.accentGreen} />
            </span>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Nothing here yet</p>
            <p style={{ margin: 0, fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>
              {scope === 'everyone' ? 'Activity across your projects will show up here.' : "You haven't done anything yet."}
            </p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {Array.from({ length: MAX_ROWS }).map((_, index) => {
            const isLast = index === MAX_ROWS - 1;

            // Only the first slot carries the loading/error message —
            // mirrors ForYouSection's "one message row + fillers" pattern.
            if (isLoading || isError) {
              if (index !== 0) return <FillerRow key={`status-filler-${index}`} isLast={isLast} />;
              return (
                <div key="status-slot" style={{ display: 'flex', alignItems: 'center', minHeight: 44 }}>
                  <p role={isError ? 'alert' : 'status'} style={{ margin: 0, fontSize: 13, color: DASHBOARD_COLORS.textFaint }}>
                    {isError ? (
                      <>
                        Couldn't load activity.{' '}
                        <button
                          type="button"
                          onClick={load}
                          style={{ fontSize: 13, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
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
              <div key={index} style={{ display: 'flex', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: DASHBOARD_COLORS.accentGreen, marginTop: 5, flex: 'none' }} />
                  {/* No connector line under the last row — nothing below it to connect to. */}
                  {!isLast && items[index + 1] && (
                    <span style={{ flex: 1, width: 1, background: DASHBOARD_COLORS.border, marginTop: 2 }} />
                  )}
                </div>
                <div style={{ paddingBottom: 18, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13.5, color: DASHBOARD_COLORS.textPrimary, lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span style={{ fontWeight: 700 }}>{item.actor}</span>
                    {item.text}
                    {item.bold && <span style={{ fontWeight: 700 }}>{item.bold}</span>}
                    {item.suffix}
                  </p>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>{item.meta}</p>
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
        style={{ display: 'block', marginTop: 'auto', paddingTop: 20, fontSize: 12.5, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen }}
      >
        All activity →
      </a>
    </section>
  );
}