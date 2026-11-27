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

const MAX_DEADLINES = 3;
const ROW_GAP = 10;

// Shared look for every row-shaped slot — a real deadline, a loading/error
// message, or an invisible filler — so they're all exactly the same size
// without having to hardcode a pixel height anywhere. (A fixed `height`
// here previously compressed real rows noticeably shorter than the
// original hand-built design; letting the browser size the box from its
// own padding + content, the same way the original rows did, was the fix.)
const ROW_STYLE = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  background: 'var(--accent-bg)',
  border: '1px solid var(--accent-border)',
  borderRadius: 8,
  padding: '9px 10px',
  boxSizing: 'border-box',
};

/**
 * "Upcoming Deadline" user story (non-MVP). Shows the signed-in user's
 * nearest deadlines — date tile + title + status/project — each a link
 * straight to that task on the Kanban board.
 *
 * Not hardcoded any more: GET /api/tasks (the same endpoint every other
 * dashboard widget uses), filtered to this user's own tasks that have a
 * due date, sorted earliest-first (an overdue task sorts ahead of a
 * future one, same as it would on the Calendar page). utils/deadline.js's
 * getDeadline() backs the status word ("Overdue", "Due today", "Due
 * soon", "Due") — the same helper the Calendar page (#tasksdue, via
 * TaskWorkspace.jsx) uses, so it always agrees with that page — but only
 * the word itself is shown, not its full date: the day/month tile to the
 * left of each row already carries the date, and tasks have no due
 * *time* (dueDate is a plain calendar date) to put there instead, so
 * repeating the date on both would just be the same fact twice and crowd
 * out the project name.
 *
 * Whatever is being shown — loading, an error, real deadlines, or
 * genuinely none at all — the row list always takes up exactly
 * MAX_DEADLINES rows' worth of height. Real rows, the loading/error
 * message, and filler all share ROW_STYLE, so they're naturally the same
 * size; a filler row repeats a real row's structure (not just a blank
 * div) with its text hidden (`visibility: hidden`) rather than a guessed
 * pixel height, so it can never drift out of sync with how a real row
 * actually renders. The truly-empty state reuses the same trick: 3
 * invisible filler rows set the block's height, and the friendly message
 * is centered over them absolutely, so the card never resizes depending
 * on how many deadlines currently exist.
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
            const statusWord = getDeadline(t).label.split(' · ')[0];
            return {
              day: String(parts.day).padStart(2, '0'),
              month: parts.date.toLocaleDateString(undefined, { month: 'short' }),
              title: t.title,
              statusLabel: statusWord,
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

  // A filler row: same markup/sizing as a real one, just with its content
  // invisible — guarantees pixel-identical height to a real row without
  // hand-measuring one.
  function FillerRow({ marginBottom }) {
    return (
      <div aria-hidden="true" style={{ ...ROW_STYLE, visibility: 'hidden', marginBottom }}>
        <div style={{ width: 32, flex: 'none', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.1 }}>00</p>
          <p style={{ margin: 0, fontSize: 8.5, lineHeight: 1.1 }}>···</p>
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 12.5 }}>Placeholder title</p>
          <p style={{ margin: '1px 0 0', fontSize: 11 }}>Placeholder meta</p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Upcoming" style={{ display: 'flex', flexDirection: 'column', flex: 1, background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Upcoming</h2>
        <CalendarIcon />
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>
        {isTrulyEmpty
          ? "You're all caught up"
          : isLoading || isError
            ? 'Your upcoming deadlines'
            : `Your next ${deadlines.length} deadline${deadlines.length === 1 ? '' : 's'}`}
      </p>

      {isTrulyEmpty ? (
        // Same 3-filler-row stack used elsewhere in this card, so the
        // block is exactly as tall as 3 real rows would be — the message
        // just sits centered on top of it instead of replacing it.
        <div style={{ position: 'relative' }}>
          {Array.from({ length: MAX_DEADLINES }).map((_, index) => (
            <FillerRow key={`empty-filler-${index}`} marginBottom={index === MAX_DEADLINES - 1 ? 0 : ROW_GAP} />
          ))}
          <div
            role="status"
            style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, textAlign: 'center' }}
          >
            <span style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
              <CalendarIcon size={16} color={DASHBOARD_COLORS.accentGreen} />
            </span>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Nothing on the horizon</p>
            <p style={{ margin: 0, fontSize: 11.5, color: DASHBOARD_COLORS.textFaint }}>No upcoming deadlines right now.</p>
          </div>
        </div>
      ) : (
        Array.from({ length: MAX_DEADLINES }).map((_, index) => {
          const marginBottom = index === MAX_DEADLINES - 1 ? 0 : ROW_GAP;

          // Only the first slot carries the loading/error message —
          // mirrors ForYouSection's "one message row + fillers" pattern,
          // so this card's height stays identical across every state.
          if (isLoading || isError) {
            if (index !== 0) return <FillerRow key={`filler-${index}`} marginBottom={marginBottom} />;
            return (
              <div key="status-slot" role={isError ? 'alert' : 'status'} style={{ ...ROW_STYLE, marginBottom }}>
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
          if (!deadline) return <FillerRow key={`filler-${index}`} marginBottom={marginBottom} />;
          return (
            <a
              key={deadline.taskId}
              href="#kanban"
              aria-label={`${deadline.title}, ${deadline.statusLabel}, ${deadline.project}, opens that task on the Kanban board`}
              onClick={(event) => {
                event.preventDefault();
                openTaskOnBoard({ id: deadline.taskId, projectId: deadline.projectId, projectName: deadline.project });
              }}
              style={{ ...ROW_STYLE, marginBottom }}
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