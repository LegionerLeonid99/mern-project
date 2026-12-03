import { useCallback, useEffect, useState } from 'react';
import { authHeaders, getSession } from '../../api/auth';
import { openTaskOnBoard } from '../../utils/taskLinks';
import { hasLoggedContext } from '../../utils/kanban.js';

// Same base URL rules as StatCardsRow.jsx / ForYouSection.jsx.
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// "Most recent" always reserves MAX_RECENT rows, so the card keeps one height
// whether 0, 1 or 2 tasks have a prompt logged.
const MAX_RECENT = 2;
// Each row is h-[34px]; the empty block is h-[78px] (2 rows + the 10px gap).

function timeAgo(isoDate) {
  if (!isoDate) return 'recently';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

/**
 * "AI Prompts logged" summary: how many of the signed-in user's active tasks have a
 * prompt logged (the task modal's context fields), a progress bar for that ratio and
 * links to the two most recent. Scoped to tasks assigned to the user; it reads
 * GET /api/tasks and filters client-side.
 *
 * The fill comes from the --ai-ctx-* properties in index.css: a soft lavender in
 * light mode and a deep purple gradient in dark mode.
 */
export default function AIContextPanel({ onViewAllClick }) {
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [activeTaskCount, setActiveTaskCount] = useState(0);
  const [totalTaskCount, setTotalTaskCount] = useState(0);
  const [recentTasks, setRecentTasks] = useState([]);

  const load = useCallback(() => {
    fetch(`${API_BASE}/api/tasks`, { headers: authHeaders() })
      .then((res) => res.json())
      .then((json) => {
        if (!json.ok) throw new Error(json.error || 'Failed to load tasks');
        const email = getSession()?.user?.email || 'demo@example.com';
        const mine = (json.data?.tasks || []).filter(
          (t) => t.assigneeUserId === email && t.status !== 'done',
        );
        // A new task's context starts as the untouched template headings, so check for
        // real content with hasLoggedContext() instead of a plain non-empty test.
        const withContext = mine.filter((t) => hasLoggedContext(t.context));
        const recent = [...withContext]
          .sort((a, b) => new Date(b.contextUpdatedAt || 0) - new Date(a.contextUpdatedAt || 0))
          .slice(0, MAX_RECENT)
          .map((t) => ({
            title: t.title,
            project: t.projectName,
            loggedAgo: timeAgo(t.contextUpdatedAt),
            // Lets each "Most recent" row link to its task on the board.
            taskId: t.id,
            projectId: t.projectId,
          }));
        setActiveTaskCount(withContext.length);
        setTotalTaskCount(mine.length);
        setRecentTasks(recent);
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

  const percent = totalTaskCount > 0 ? Math.round((activeTaskCount / totalTaskCount) * 100) : 0;
  const isLoading = status === 'loading';
  const isError = status === 'error';
  // Ready but no active tasks at all (distinct from tasks existing with none logged).
  const isNoTasks = status === 'ready' && totalTaskCount === 0;
  // Short message for the "Most recent" block when it has nothing real to show.
  const recentEmptyMessage = isLoading ? 'Loading…' : isError ? "Couldn't load." : 'Nothing logged yet.';

  return (
    <section
      aria-label="AI Prompts logged"
      className="rounded-[10px] p-4"
      // --ai-ctx-bg is a flat tint in light mode and a gradient in dark mode, and
      // --ai-ctx-border is a whole border shorthand, so both stay inline.
      style={{ background: 'var(--ai-ctx-bg)', border: 'var(--ai-ctx-border)' }}
    >
      {/* Display title only; the underlying field is still "AI context" elsewhere. */}
      <h2 className="m-0 text-[15px] font-bold text-[var(--ai-ctx-heading)]!">AI Prompts logged</h2>
      <p className="m-0 mt-0.5 text-xs text-[var(--ai-ctx-text)]">Tasks with a prompt logged</p>

      {/* Every state renders the same stat line, bar and "Most recent" block so the card
          keeps one height. The stat line has a fixed height because the loading, error
          and empty branches use smaller text whose line box would otherwise be shorter. */}
      <p className="m-0 mt-3.5 flex h-[30px] items-center truncate text-[26px] leading-[1.1] font-bold text-[var(--ai-ctx-heading)]">
        {isLoading ? (
          <span role="status" className="text-[13px] font-semibold text-[var(--ai-ctx-text)]">Loading…</span>
        ) : isError ? (
          <span role="alert" className="text-[13px] font-semibold text-[var(--ai-ctx-text)]">
            Couldn't load tasks.{' '}
            <button
              type="button"
              onClick={load}
              className="cursor-pointer p-0 text-[13px] font-semibold text-[var(--ai-ctx-link)]"
            >
              Try again
            </button>
          </span>
        ) : isNoTasks ? (
          <span role="status" className="text-[13px] font-semibold text-[var(--ai-ctx-text)]">
            No active tasks assigned to you yet.
          </span>
        ) : (
          // One wrapping <span>, not a Fragment: this <p> is flex, so two separate children
          // would each trim the space between them ("0of 1").
          <span>
            {activeTaskCount}{' '}
            {/* Small on purpose so a long ratio like "20 of 100" still fits; the <p> truncates beyond that. */}
            <span className="text-[11px] font-semibold text-[var(--ai-ctx-text)]">of {totalTaskCount} tasks have a prompt logged</span>
          </span>
        )}
      </p>

      <div className="mt-2.5 h-[5px] overflow-hidden rounded-[3px] bg-[var(--ai-ctx-track)]">
        <div
          className="h-full rounded-[3px] bg-[image:var(--ai-ctx-bar-bg)]"
          style={{ width: `${isLoading || isError || isNoTasks ? 0 : percent}%` }}
        />
      </div>

      <div className="mt-4">
        <p className="m-0 mb-[3px] text-[10px] font-bold tracking-[0.4px] text-[var(--ai-ctx-label)] uppercase">
          Most recent
        </p>
        {recentTasks.length === 0 ? (
          // Covers every empty reason (loading, error, no tasks, none logged) with a message
          // filling the full MAX_RECENT-row height.
          <div className="flex h-[78px] items-center">
            <p role={isLoading ? 'status' : isError ? 'alert' : 'status'} className="m-0 text-[12.5px] text-[var(--ai-ctx-text)]">{recentEmptyMessage}</p>
          </div>
        ) : (
          Array.from({ length: MAX_RECENT }).map((_, index) => {
            const task = recentTasks[index];
            const spacing = index === 0 ? '' : 'mt-2.5';
            if (!task) {
              // Faint placeholder keeps the block MAX_RECENT rows tall.
              return (
                <div key={`recent-filler-${index}`} className={`flex h-[34px] items-center ${spacing}`}>
                  <p className="m-0 text-xs text-[var(--ai-ctx-text)] italic">Nothing else logged yet</p>
                </div>
              );
            }
            return (
              <a
                key={task.taskId || task.title}
                href="#kanban"
                aria-label={`${task.title}, ${task.project}, logged ${task.loggedAgo}, opens that task on the Kanban board`}
                onClick={(event) => {
                  event.preventDefault();
                  openTaskOnBoard({ id: task.taskId, projectId: task.projectId, projectName: task.project });
                }}
                className={`block h-[34px] overflow-hidden ${spacing}`}
              >
                <p className="m-0 truncate text-[13px] leading-[17px] font-semibold text-[var(--ai-ctx-heading)]">
                  {task.title}
                </p>
                <p className="m-0 mt-0.5 truncate text-[11.5px] leading-[15px] text-[var(--ai-ctx-text)]">
                  {task.project} · logged {task.loggedAgo}
                </p>
              </a>
            );
          })
        )}
      </div>

      <a
        href="#"
        aria-label="View all tasks with an AI prompt logged"
        onClick={onViewAllClick}
        className="mt-3.5 block text-[12.5px] font-semibold text-[var(--ai-ctx-link)]"
      >
        View all →
      </a>
    </section>
  );
}