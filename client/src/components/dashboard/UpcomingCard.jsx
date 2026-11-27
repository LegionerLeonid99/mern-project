import { useCallback, useEffect, useState } from 'react';
import { DASHBOARD_COLORS } from './dashboardColors';
import { CalendarIcon } from './dashboardIcons';
import { authHeaders, getSession } from '../../api/auth';
import { openTaskOnBoard } from '../../utils/taskLinks';
import { dateParts, getDeadline } from '../../utils/deadline';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Always exactly this many deadline slots' worth of height, whatever the
// real count is (0, 1, 2, or 3+) — same fixed-slot pattern already used by
// ForYouSection/AIContextPanel, so this card never resizes as its data
// changes.
const MAX_DEADLINES = 3;
const ROW_HEIGHT = 46;
const ROW_GAP = 10;

/**
 * "Upcoming Deadline" user story (non-MVP). Shows the signed-in user's
 * nearest deadlines — date tile + title + due-status/project — each a
 * link straight to that task on the Kanban board.
 *
 * Not hardcoded any more: GET /api/tasks (the same endpoint every other
 * dashboard widget uses), filtered to this user's own tasks that have a
 * due date, sorted earliest-first (an overdue task sorts ahead of a
 * future one, same as it would on the Calendar page). The due-status
 * text (e.g. "Overdue · Nov 22, 2026", "Due today · ...") comes from
 * utils/deadline.js's getDeadline() — the same helper the Calendar page
 * (#tasksdue, via TaskWorkspace.jsx) uses — so the wording here always
 * matches the Calendar page instead of being invented separately.
 *
 * The date block (day number + month, stacked) is its own small tile
 * rather than plain inline text, to read at a glance the way a
 * physical calendar page does.
 *
 * Whatever is being shown — loading, an error, real deadlines, or
 * genuinely none at all — the content area always takes up exactly
 * MAX_DEADLINES rows' worth of height (real rows, filler rows, or one
 * centered empty-state message sized to match), so the card's height
 * never depends on how many deadlines currently exist.
 *
 * Sits last in MainContent's right column, same as Recent Activity sits
 * last in the left column — both columns are stretched to equal height
 * by the grid they're in, and both of these cards are `flex: 1` within
 * their column, so whichever column has less content grows to fill the
 * leftover space. That keeps the two columns' bottom edges level
 * regardless of which side has more content.
 */
export default function UpcomingCard({ onViewAllClick }) {
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [deadlines, setDeadlines] = useState([]);

  const load = useCallback(() => {
    fetch(`${API_BASE}/api/tasks`, { headers: authHeaders() })
      .then((res) => res.json())
      .then((json) => {
        if (!json.ok) throw new Error(json.error || 'Failed to load tasks');
        const email = getSession()?.user?.email || 'demo@example.com';
        const mine = (json.data?.tasks || [])
          .filter((t) => t.assigneeUserId === email && t.status !== 'done' && dateParts(t.dueDate))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .slice(0, MAX_DEADLINES)
          .map((t) => {
            const parts = dateParts(t.dueDate);
            const { label } = getDeadline(t);
            return {
              day: String(parts.day).padStart(2, '0'),
              month: parts.date.toLocaleDateString(undefined, { month: 'short' }),
              title: t.title,
              statusLabel: label,
              project: t.projectName,
              taskId: t.id,
              projectId: t.projectId,
            };
          });
        setDeadlines(mine);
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

  const isLoading = status === 'loading';
  const isError = status === 'error';
  const isTrulyEmpty = !isLoading && !isError && deadlines.length === 0;

  return (
    <section aria-label="Upcoming" style={{ display: 'flex', flexDirection: 'column', flex: 1, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Upcoming</h2>
        <CalendarIcon />
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>Your nearest deadlines</p>

      {isTrulyEmpty ? (
        // One centered block, sized to the same total height MAX_DEADLINES
        // real rows would take (rows + the gaps between them), so the
        // card doesn't shrink just because nothing is currently due.
        <div
          role="status"
          style={{ height: ROW_HEIGHT * MAX_DEADLINES + ROW_GAP * (MAX_DEADLINES - 1), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, textAlign: 'center' }}
        >
          <span style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
            <CalendarIcon size={16} color={DASHBOARD_COLORS.accentGreen} />
          </span>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Nothing on the horizon</p>
          <p style={{ margin: 0, fontSize: 11.5, color: DASHBOARD_COLORS.textFaint }}>No upcoming deadlines right now.</p>
        </div>
      ) : (
        Array.from({ length: MAX_DEADLINES }).map((_, index) => {
          const marginBottom = index === MAX_DEADLINES - 1 ? 0 : ROW_GAP;

          // Only the first slot carries the loading/error message —
          // mirrors ForYouSection's "one message row + fillers" pattern,
          // so this card's height stays identical across every state.
          if (isLoading || isError) {
            if (index !== 0) {
              return <div key={`filler-${index}`} aria-hidden="true" style={{ height: ROW_HEIGHT, marginBottom }} />;
            }
            return (
              <div
                key="status-slot"
                role={isError ? 'alert' : 'status'}
                style={{ height: ROW_HEIGHT, boxSizing: 'border-box', display: 'flex', alignItems: 'center', padding: '0 10px', marginBottom, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8 }}
              >
                <p style={{ margin: 0, fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>
                  {isError ? (
                    <>
                      Couldn't load your deadlines.{' '}
                      <button
                        type="button"
                        onClick={load}
                        style={{ fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                      >
                        Try again
                      </button>
                    </>
                  ) : (
                    'Loading your deadlines…'
                  )}
                </p>
              </div>
            );
          }

          const deadline = deadlines[index];
          if (!deadline) {
            return <div key={`filler-${index}`} aria-hidden="true" style={{ height: ROW_HEIGHT, marginBottom }} />;
          }
          return (
            <a
              key={deadline.taskId}
              href="#kanban"
              aria-label={`${deadline.title}, ${deadline.statusLabel}, ${deadline.project}, opens that task on the Kanban board`}
              onClick={(event) => {
                event.preventDefault();
                openTaskOnBoard({ id: deadline.taskId, projectId: deadline.projectId, projectName: deadline.project });
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 10, height: ROW_HEIGHT, boxSizing: 'border-box', overflow: 'hidden', background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8, padding: '0 10px', marginBottom }}
            >
              <div style={{ width: 32, flex: 'none', textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen, lineHeight: 1.1 }}>{deadline.day}</p>
                <p style={{ margin: 0, fontSize: 8.5, fontWeight: 700, letterSpacing: 0.3, textTransform: 'uppercase', color: DASHBOARD_COLORS.accentGreen }}>{deadline.month}</p>
              </div>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{deadline.title}</p>
                <p style={{ margin: '1px 0 0', fontSize: 11, color: DASHBOARD_COLORS.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{deadline.statusLabel} · {deadline.project}</p>
              </div>
            </a>
          );
        })
      )}

      {/* marginTop: 'auto' pins this to the bottom of the card — when
          `flex: 1` above gives the card extra height to match the column
          next to it, the gap lands here instead of stretching the
          deadline list apart. */}
      <div style={{ marginTop: 'auto', paddingTop: 12 }}>
        <button
          type="button"
          aria-label="View all upcoming deadlines"
          onClick={onViewAllClick}
          style={{ width: '100%', fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.textMuted, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 7, padding: 9, cursor: 'pointer' }}
        >
          View all
        </button>
      </div>
    </section>
  );
}