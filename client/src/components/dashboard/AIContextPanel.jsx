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

// "Most recent" always reserves space for exactly this many rows, whether
// 0, 1, or MAX_RECENT tasks actually have a prompt logged — otherwise the
// card gets shorter every time fewer tasks qualify (most recently: when
// hasLoggedContext() stopped counting an untouched CONTEXT_TEMPLATE as
// "logged"), which throws off its height against the dashboard's other
// cards next to it.
const MAX_RECENT = 2;
const RECENT_ROW_HEIGHT = 34;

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
 * "AI Context" summary panel — the app's key differentiator: a running
 * count of how many of the user's active tasks have an AI prompt logged
 * against them (the task modal's own "context"/"contextTool" fields —
 * see TaskModal.jsx, already a real, working per-task feature), a
 * progress bar for that ratio, and a shortcut to the two most recently
 * logged ones.
 *
 * Scoped to tasks assigned to the signed-in user (same scope as the
 * dashboard's "My tasks"/"Assigned to me" widgets), not every task across
 * every project — fetches GET /api/tasks (same endpoint those use) and
 * filters client-side, rather than a new endpoint, since the data was
 * already there.
 *
 * Rendered as a gradient-filled <section> with no border (unlike the
 * white bordered cards elsewhere on the dashboard), so it visually
 * stands apart from ordinary stat/content cards rather than looking
 * like one more of them. The fill layers a soft purple radial glow in
 * the top-left corner over a linear gradient — but unlike the fixed
 * "always dark" accent cards (ProjectProgressCard, the Invitations
 * sidebar panel), this one keeps its original soft-lavender look in
 * light mode and switches to a deep purple gradient in dark mode, via
 * the --ai-ctx-* custom properties defined in index.css. That's what
 * lets it look designed in light mode (pastel card, dark navy text)
 * and still read cleanly in dark mode (deep gradient, white text)
 * instead of one look leaking into the other theme.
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
        // A brand-new task's context field starts out as the untouched
        // CONTEXT_TEMPLATE (just the "## Background" etc. headings), so a
        // plain non-empty check would count it as "logged" before anyone
        // wrote anything under those headings — hasLoggedContext() checks
        // for actual content instead.
        const withContext = mine.filter((t) => hasLoggedContext(t.context));
        const recent = [...withContext]
          .sort((a, b) => new Date(b.contextUpdatedAt || 0) - new Date(a.contextUpdatedAt || 0))
          .slice(0, MAX_RECENT)
          .map((t) => ({
            title: t.title,
            project: t.projectName,
            loggedAgo: timeAgo(t.contextUpdatedAt),
            // Lets each "Most recent" row link straight to this task on
            // the Kanban board (see utils/taskLinks.js) instead of nowhere.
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
  // "Ready, but this user has no active tasks at all" — different from
  // "ready, has tasks, just none with a prompt logged yet" (recentTasks
  // empty but totalTaskCount > 0), which still shows the real 0-of-N line.
  const isNoTasks = status === 'ready' && totalTaskCount === 0;
  // What to show in the "Most recent" block when there's nothing real to
  // show there (loading, an error, no tasks, or ready with zero logged) —
  // deliberately generic/short wording rather than repeating the stat
  // line's own message a second time right below it.
  const recentEmptyMessage = isLoading ? 'Loading…' : isError ? "Couldn't load." : 'Nothing logged yet.';

  return (
    <section
      aria-label="AI Prompts logged"
      style={{
        background: 'var(--ai-ctx-bg)',
        border: 'var(--ai-ctx-border)',
        borderRadius: 10,
        padding: 16,
      }}
    >
      {/* Display title only — the underlying feature/field is still "AI
          context" everywhere else (task modal field, hasLoggedContext(),
          AIContextBadge). This heading was renamed to read more plainly
          as what it actually counts: tasks with a prompt written down. */}
      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--ai-ctx-heading)' }}>AI Prompts logged</h2>
      <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ai-ctx-text)' }}>Tasks with a prompt logged</p>

      {/* Every state (loading, error, no tasks, or real data) renders this
          same stat line + progress bar + "Most recent" block — only the
          text/values inside change — so the card is always exactly the
          same height regardless of which state it's in. Previously
          loading/error/no-tasks skipped this whole block for a single
          short line instead, which made the card visibly shorter in
          those states than once real data arrived.

          Number and label stay on one line together (e.g. "1 of 1 tasks
          have a prompt logged") — `whiteSpace: 'nowrap'` plus ellipsis
          overflow stops this text from wrapping (it used to, and whether
          "N of M tasks have a prompt logged" wrapped or not depended on
          the digits involved, which changed the card's height).

          This line also has a fixed `height` (not just a font-size) and
          centers its content with flex, because line-height is inherited
          as a ratio, not a fixed pixel value: the loading/error/no-tasks
          branches render a smaller 13px <span> instead of this <p>'s own
          26px text, so without a fixed height their line box came out
          noticeably shorter than the real-data line's — the actual cause
          of this card looking "slightly longer" with real numbers than
          with little/no data, which in turn pushed ProjectProgressCard
          and UpcomingCard down below it. Fixing the height directly means
          the line is the same regardless of which font-size is inside. */}
      <p style={{ margin: '14px 0 0', height: 30, display: 'flex', alignItems: 'center', fontSize: 26, fontWeight: 700, color: 'var(--ai-ctx-heading)', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {isLoading ? (
          <span role="status" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-ctx-text)' }}>Loading…</span>
        ) : isError ? (
          <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-ctx-text)' }}>
            Couldn't load tasks.{' '}
            <button
              type="button"
              onClick={load}
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-ctx-link)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
            >
              Try again
            </button>
          </span>
        ) : isNoTasks ? (
          <span role="status" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-ctx-text)' }}>
            No active tasks assigned to you yet.
          </span>
        ) : (
          // A single wrapping <span> here, not a Fragment, is what matters:
          // this <p> is `display: 'flex'` (for the fixed-height centering
          // above), so any direct children are their own separate flex
          // items — and a flex item's own box edge trims leading/trailing
          // whitespace, same as a block edge does. With the number and the
          // label <span> as two separate flex items, the space between them
          // sat right on that boundary and got silently dropped ("0of 1"
          // instead of "0 of 1"). Making them both live inside one <span>
          // means there's only one flex item under the <p>; the number and
          // label flow as ordinary inline text inside it, where a space
          // between them isn't at any box edge and renders normally.
          <span>
            {activeTaskCount}{' '}
            {/* Smaller than the number on purpose (11px, down from 14px) —
                sized for the worst realistic case (e.g. "20 of 100"), not
                just today's numbers, so this stays readable instead of
                getting cut off as task counts grow. `nowrap` + ellipsis on
                the <p> is still the fallback behind this for anything even
                longer than that. */}
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ai-ctx-text)' }}>of {totalTaskCount} tasks have a prompt logged</span>
          </span>
        )}
      </p>

      <div style={{ height: 5, borderRadius: 3, background: 'var(--ai-ctx-track)', overflow: 'hidden', marginTop: 10 }}>
        <div
          style={{ height: '100%', width: `${isLoading || isError || isNoTasks ? 0 : percent}%`, borderRadius: 3, background: 'var(--ai-ctx-bar-bg)' }}
        />
      </div>

      <div style={{ margin: '16px 0 0' }}>
        <p style={{ margin: '0 0 3px', fontSize: 10, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--ai-ctx-label)' }}>
          Most recent
        </p>
        {recentTasks.length === 0 ? (
          // Covers every reason this list could be empty (still loading,
          // errored, no tasks assigned, or ready with nothing logged) —
          // a visible message filling the full MAX_RECENT-rows height,
          // not blank space, so the card doesn't look like it's missing
          // content.
          <div style={{ height: RECENT_ROW_HEIGHT * MAX_RECENT + 10, display: 'flex', alignItems: 'center' }}>
            <p role={isLoading ? 'status' : isError ? 'alert' : 'status'} style={{ margin: 0, fontSize: 12.5, color: 'var(--ai-ctx-text)' }}>{recentEmptyMessage}</p>
          </div>
        ) : (
          Array.from({ length: MAX_RECENT }).map((_, index) => {
            const task = recentTasks[index];
            const marginTop = index === 0 ? 0 : 10;
            if (!task) {
              // Keeps this block always MAX_RECENT rows tall even when
              // fewer tasks qualify than MAX_RECENT — a faint placeholder
              // row rather than a blank gap, so the reserved space still
              // reads as "deliberately empty" instead of looking broken.
              return (
                <div key={`recent-filler-${index}`} style={{ display: 'flex', alignItems: 'center', height: RECENT_ROW_HEIGHT, marginTop }}>
                  <p style={{ margin: 0, fontSize: 12, fontStyle: 'italic', color: 'var(--ai-ctx-text)' }}>Nothing else logged yet</p>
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
                style={{ display: 'block', height: RECENT_ROW_HEIGHT, overflow: 'hidden', marginTop }}
              >
                <p style={{ margin: 0, fontSize: 13, lineHeight: '17px', fontWeight: 600, color: 'var(--ai-ctx-heading)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {task.title}
                </p>
                <p style={{ margin: '2px 0 0', fontSize: 11.5, lineHeight: '15px', color: 'var(--ai-ctx-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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
        style={{ display: 'block', marginTop: 14, fontSize: 12.5, fontWeight: 600, color: 'var(--ai-ctx-link)' }}
      >
        View all →
      </a>
    </section>
  );
}