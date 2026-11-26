import { useCallback, useEffect, useState, useRef } from 'react';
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
 * page). Capped at 6 rows per scope — paging past that belongs behind
 * "All activity", not in a card that grows.
 *
 * This card sits last in MainContent's left column, same as Upcoming
 * sits last in the right column — both columns are stretched to equal
 * height by the grid they're in, and both of these cards are `flex: 1`
 * within their column, so whichever one has less content grows to fill
 * the leftover space. That's what keeps the two columns' bottom edges
 * level in every state (empty, a couple of rows, a full list), without
 * guessing a fixed pixel height for an activity row — real rows don't
 * have a fixed height, since their text isn't truncated and can wrap.
 */
const MAX_ROWS = 6;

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
  const ref = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const current = SCOPE_OPTIONS.find((o) => o.value === scope);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter activity by who"
        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 7, padding: '6px 10px', cursor: 'pointer' }}
      >
        {current.label}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={DASHBOARD_COLORS.accentGreen} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <ul
          role="listbox"
          style={{ position: 'absolute', top: '110%', right: 0, zIndex: 10, margin: 0, padding: 4, listStyle: 'none', background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 8, boxShadow: '0 4px 12px rgba(0,30,43,0.1)', minWidth: 120 }}
        >
          {SCOPE_OPTIONS.map((opt) => (
            <li
              key={opt.value}
              role="option"
              aria-selected={opt.value === scope}
              onClick={() => { onChange(opt.value); setOpen(false); }}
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
    return () => {
      window.removeEventListener('taskschange', load);
      window.removeEventListener('projectschange', load);
    };
  }, [load]);

  const scoped = scope === 'everyone' ? entries : entries.filter((entry) => entry.mine);
  const items = scoped.slice(0, MAX_ROWS).map((entry) => ({ ...activityPhrase(entry), meta: activityMeta(entry) }));

  return (
    <section aria-label="Recent activity" style={{ display: 'flex', flexDirection: 'column', flex: 1, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '20px 20px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Recent activity</h2>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>What's happening across your projects</p>
        </div>
        <ActivityScopeDropdown scope={scope} onChange={setScope} />
      </div>

      {status === 'loading' ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 0' }}>
          <p role="status" style={{ margin: 0, fontSize: 13, color: DASHBOARD_COLORS.textFaint }}>Loading activity…</p>
        </div>
      ) : status === 'error' ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 0' }}>
          <p role="alert" style={{ margin: 0, fontSize: 13, color: DASHBOARD_COLORS.textFaint }}>
            Couldn't load activity.{' '}
            <button
              type="button"
              onClick={load}
              style={{ fontSize: 13, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
            >
              Try again
            </button>
          </p>
        </div>
      ) : items.length === 0 ? (
        // Centered icon + two-line message. `flex: 1` lets this block (and
        // so the card as a whole) grow to match the column next to it
        // instead of needing a guessed height.
        <div
          role="status"
          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, textAlign: 'center', padding: '24px 0' }}
        >
          <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
            <ClockIcon size={18} color={DASHBOARD_COLORS.accentGreen} />
          </span>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Nothing here yet</p>
          <p style={{ margin: 0, fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>
            {scope === 'everyone' ? 'Activity across your projects will show up here.' : "You haven't done anything yet."}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {items.map((item, index) => (
            <div key={index} style={{ display: 'flex', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: DASHBOARD_COLORS.accentGreen, marginTop: 5, flex: 'none' }} />
                {/* No connector line under the last row — nothing below it to connect to. */}
                {index < items.length - 1 && (
                  <span style={{ flex: 1, width: 1, background: DASHBOARD_COLORS.border, marginTop: 2 }} />
                )}
              </div>
              <div style={{ paddingBottom: 18, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13.5, color: DASHBOARD_COLORS.textPrimary, lineHeight: 1.4 }}>
                  <span style={{ fontWeight: 700 }}>{item.actor}</span>
                  {item.text}
                  {item.bold && <span style={{ fontWeight: 700 }}>{item.bold}</span>}
                  {item.suffix}
                </p>
                <p style={{ margin: '3px 0 0', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>{item.meta}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* marginTop: 'auto' pins this to the bottom of the card — when
          `flex: 1` above gives the card extra height to match the column
          next to it, the gap lands here instead of stretching the
          activity list apart. */}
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