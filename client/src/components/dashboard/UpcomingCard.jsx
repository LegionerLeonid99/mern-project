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

// Shared look for every row-shaped slot (a deadline, a status message or a hidden
// filler), so all of them size themselves identically from padding and content.
const ROW_CLASS = 'box-border flex items-center gap-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2.5 py-[9px]';
// Space between rows (10px); the last row has none.
const ROW_GAP_CLASS = 'mb-2.5';
/**
 * "Upcoming" card: the signed-in user's nearest deadlines, each linking to its task
 * on the board. Reads GET /api/tasks, keeps the user's tasks that have a due date
 * and sorts earliest first (overdue ahead of future). The status word comes from
 * utils/deadline.js getDeadline(), the same helper the Calendar page uses; the
 * date itself is in the day/month tile, so it is not repeated.
 *
 * The list always takes MAX_DEADLINES rows of height, whether it shows deadlines,
 * a loading or error message, or nothing. Fillers repeat a real row's structure
 * with hidden text, so they cannot drift from the real height, and the empty
 * message is centred over them.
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
    window.addEventListener('sessionchange', load);
    return () => {
      window.removeEventListener('taskschange', load);
      window.removeEventListener('projectschange', load);
      window.removeEventListener('sessionchange', load);
    };
  }, [load]);

  const isLoading = status === 'loading';
  const isError = status === 'error';
  const isTrulyEmpty = !isLoading && !isError && deadlines.length === 0;

  // Filler row: a real row's markup with hidden content, so the height always matches.
  function FillerRow({ spacing }) {
    return (
      <div aria-hidden="true" className={`${ROW_CLASS} invisible ${spacing}`}>
        <div className="w-8 flex-none text-center">
          <p className="m-0 text-[13px] leading-[1.1]">00</p>
          <p className="m-0 text-[8.5px] leading-[1.1]">···</p>
        </div>
        <div className="min-w-0">
          <p className="m-0 text-[12.5px]">Placeholder title</p>
          <p className="m-0 mt-px text-[11px]">Placeholder meta</p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Upcoming" className="flex flex-col rounded-[10px] border border-t-[3px] border-[var(--border)] border-t-[var(--accent)] bg-[var(--bg)] p-[18px]">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="m-0 text-[14.5px] font-bold text-[var(--text-h)]">Upcoming</h2>
        <CalendarIcon />
      </div>
      <p className="m-0 mb-3 text-xs text-[var(--text)]">
        {isTrulyEmpty
          ? "You're all caught up"
          : isLoading || isError
            ? 'Your upcoming deadlines'
            : `Your next ${deadlines.length} deadline${deadlines.length === 1 ? '' : 's'}`}
      </p>

      {isTrulyEmpty ? (
        // Filler stack sets the height; the message is centred over it.
        <div className="relative">
          {Array.from({ length: MAX_DEADLINES }).map((_, index) => (
            <FillerRow key={`empty-filler-${index}`} spacing={index === MAX_DEADLINES - 1 ? '' : ROW_GAP_CLASS} />
          ))}
          <div
            role="status"
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center"
          >
            <span className="mb-0.5 flex size-[34px] items-center justify-center rounded-full bg-[var(--accent-bg)]">
              <CalendarIcon size={16} color={DASHBOARD_COLORS.accentGreen} />
            </span>
            <p className="m-0 text-[13px] font-bold text-[var(--text-h)]">Nothing on the horizon</p>
            <p className="m-0 text-[11.5px] text-[var(--text)]">No upcoming deadlines right now.</p>
          </div>
        </div>
      ) : (
        Array.from({ length: MAX_DEADLINES }).map((_, index) => {
          const spacing = index === MAX_DEADLINES - 1 ? '' : ROW_GAP_CLASS;

          // Only the first slot carries the loading/error message; the rest are fillers.
          if (isLoading || isError) {
            if (index !== 0) return <FillerRow key={`filler-${index}`} spacing={spacing} />;
            return (
              <div key="status-slot" role={isError ? 'alert' : 'status'} className={`${ROW_CLASS} ${spacing}`}>
                <p className="m-0 text-[12.5px] text-[var(--text)]">
                  {isError ? (
                    <>
                      Couldn't load your deadlines.{' '}
                      <button
                        type="button"
                        onClick={load}
                        className="cursor-pointer p-0 text-[12.5px] font-semibold text-[var(--accent)]"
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
          if (!deadline) return <FillerRow key={`filler-${index}`} spacing={spacing} />;
          return (
            <a
              key={deadline.taskId}
              href="#kanban"
              aria-label={`${deadline.title}, ${deadline.statusLabel}, ${deadline.project}, opens that task on the Kanban board`}
              onClick={(event) => {
                event.preventDefault();
                openTaskOnBoard({ id: deadline.taskId, projectId: deadline.projectId, projectName: deadline.project });
              }}
              className={`${ROW_CLASS} ${spacing}`}
            >
              <div className="w-8 flex-none text-center">
                <p className="m-0 text-[13px] leading-[1.1] font-bold text-[var(--accent)]">{deadline.day}</p>
                <p className="m-0 text-[8.5px] font-bold tracking-[0.3px] text-[var(--accent)] uppercase">{deadline.month}</p>
              </div>
              <div className="min-w-0">
                <p className="m-0 truncate text-[12.5px] font-semibold text-[var(--text-h)]">{deadline.title}</p>
                <p className="m-0 mt-px truncate text-[11px] text-[var(--text)]">{deadline.statusLabel} · {deadline.project}</p>
              </div>
            </a>
          );
        })
      )}

      <div className="mt-3">
        <button
          type="button"
          aria-label="View all upcoming deadlines"
          onClick={onViewAllClick}
          className="w-full cursor-pointer rounded-[7px] border border-[var(--border)] bg-[var(--bg)] p-[9px] text-[12.5px] font-semibold text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          View all
        </button>
      </div>
    </section>
  );
}