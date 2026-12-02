import { useCallback, useEffect, useId, useRef, useState } from 'react';
import TaskRow from './TaskRow';
import { CheckListIcon, MessageIcon, ClockIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';
import { authHeaders, getSession } from '../../api/auth';
import { getRecentViews } from '../../utils/recentViews';
import { fetchMentions } from '../../api/dashboard';
import { getSeenAssignedTaskIds, seedAssignedTaskBaseline, markAssignedTaskOpened } from '../../utils/assignedTaskAlerts';
import { getOpenedMentionIds, seedMentionOpenedBaseline, markMentionOpened } from '../../utils/mentionAlerts';

// Same base URL rules as StatCardsRow.jsx / api/tasks.js.
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Translucent icon-chip backgrounds so they sit correctly over the card.
const GREEN_BG = 'var(--accent-bg)';
const BLUE_BG = 'light-dark(rgba(51,79,215,0.1), rgba(139,180,255,0.16))';
const NEUTRAL_BG = DASHBOARD_COLORS.neutralIconBg;

// Max rows shown per tab. Every tab reserves this many rows so the card keeps one height.
const MAX_ASSIGNED_ROWS = 4;
const MAX_ROWS = 4;
// Mentions are fetched past MAX_ROWS so the unread badge counts every unopened mention.
const MAX_MENTIONS_FETCH = 50;

// There is no push layer, so changes made in another session are picked up by polling.
const POLL_INTERVAL_MS = 20000;

// Every row (real, placeholder, status message) is h-20 (80px, divider
// included) to match TaskRow.jsx, and the empty state is h-80 (4 rows), so
// the card keeps one height across tabs and load states.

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

// Standalone copy of TaskWorkspace's due-bucket logic. Overdue or due within 7 days
// counts as urgent and gets the green icon.
function dueStatusFor(dueDate) {
  if (!dueDate) return { label: 'no due date', color: null, urgent: false };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  const diffDays = Math.round((due - today) / 86400000);
  if (diffDays < 0) {
    const days = Math.abs(diffDays);
    return {
      label: days === 1 ? 'due yesterday' : `due ${days} days ago`,
      color: DASHBOARD_COLORS.accentRed,
      urgent: true,
    };
  }
  if (diffDays === 0) return { label: 'due today', color: DASHBOARD_COLORS.accentRed, urgent: true };
  if (diffDays === 1) return { label: 'due tomorrow', color: null, urgent: true };
  if (diffDays <= 7) return { label: `due in ${diffDays} days`, color: null, urgent: true };
  return {
    label: `due ${due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
    color: null,
    urgent: false,
  };
}

function initialsFor(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ME';
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

/**
 * "For You" feed (user stories: For You Feed, Task Row Context).
 *
 * - Assigned to me: GET /api/tasks filtered to the signed-in user's open tasks,
 *   newest assignment first (updatedAt/createdAt; there is no 'assigned at'
 *   field). Due urgency only colours each row's icon.
 * - Mentions: GET /api/dashboard/mentions, the task comments that @-mention the
 *   user. Clicking one opens that comment on the task's board (utils/taskLinks.js).
 * - Recently viewed: a visit log (utils/recentViews.js), not a change log, so rows
 *   say "Viewed X ago" and have no actor avatar. It is stored per browser.
 */
// Icon and two-line message for a tab with no rows (not loading, not an error).
const EMPTY_TAB_ICON = {
  assigned: CheckListIcon,
  mentions: MessageIcon,
  updated: ClockIcon,
};
const EMPTY_TAB_COPY = {
  assigned: { title: "You're all caught up", subtitle: 'Nothing assigned to you right now.' },
  mentions: { title: 'No mentions yet', subtitle: "Comments and mentions will show up here." },
  updated: { title: 'Nothing viewed yet', subtitle: 'Tasks and projects you open will show up here.' },
};

// A log entry is a task view (links to the task on the board) or a project view
// (metaLabel 'Project', links to #projects). Module-level so both the lazy
// useState initializer and the 'recentviewschange' handler can call it.
function buildRecentViewRows() {
  return getRecentViews(MAX_ROWS).map((entry) => {
    const isTask = entry.type === 'task';
    const viewedAgo = timeAgo(new Date(entry.timestamp).toISOString());
    return {
      icon: isTask ? ClockIcon : FolderIcon,
      iconBg: NEUTRAL_BG,
      iconColor: DASHBOARD_COLORS.textMuted,
      title: entry.title,
      metaLabel: isTask ? 'Task' : 'Project',
      metaProject: isTask ? entry.subtitle : undefined,
      timestamp: `Viewed ${viewedAgo}`,
      taskId: isTask ? entry.id : undefined,
      projectId: isTask ? entry.projectId : undefined,
      ariaLabel: isTask
        ? `${entry.title}, Task in ${entry.subtitle}, viewed ${viewedAgo}, opens that task on the Kanban board`
        : `${entry.title}, Project, viewed ${viewedAgo}`,
    };
  });
}

const TABS = [
  { key: 'assigned', label: 'Assigned to me' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'updated', label: 'Recently viewed' },
];

export default function ForYouSection() {
  // Tab state is local; nothing outside this section needs it.
  const [activeTab, setActiveTab] = useState('assigned');
  const tabListId = useId();
  const tabRefs = useRef([]);
  const [assignedStatus, setAssignedStatus] = useState('loading'); // loading | ready | error
  const [assignedTasks, setAssignedTasks] = useState([]);
  // Unread count for the "Assigned to me" badge (the full list, not the capped rows).
  const [assignedNewCount, setAssignedNewCount] = useState(0);
  const [mentionsStatus, setMentionsStatus] = useState('loading'); // loading | ready | error
  const [mentionRows, setMentionRows] = useState([]);
  // Same idea as assignedNewCount, but for the "Mentions" tab (blue).
  const [mentionsNewCount, setMentionsNewCount] = useState(0);
  const [recentViews, setRecentViews] = useState(() => buildRecentViewRows());

  // "New task assigned" indicator (utils/assignedTaskAlerts.js).
  // The acknowledged-ids baseline is read on every load. It is seeded once on a
  // first visit and then grows one id at a time via markAssignedTaskOpened, so a
  // task stays "new" until it is actually opened. undefined = nothing loaded yet.
  const seenIdsRef = useRef(undefined);
  // Which account seenIdsRef belongs to. Switching users does not remount this
  // component, so without this the previous account's cache would be reused.
  const seenIdsEmailRef = useRef(undefined);
  // Sequence number per load: only the latest call may update state or persist, so
  // overlapping fetches (StrictMode, a taskschange next to a poll) cannot mark a new
  // task as seen before its badge shows.
  const requestSeqRef = useRef(0);

  const loadAssigned = useCallback(() => {
    const seq = ++requestSeqRef.current;
    fetch(`${API_BASE}/api/tasks`, { headers: authHeaders() })
      .then((res) => res.json())
      .then((json) => {
        if (seq !== requestSeqRef.current) return; // superseded by a newer call
        if (!json.ok) throw new Error(json.error || 'Failed to load tasks');
        const email = getSession()?.user?.email || 'demo@example.com';
        const avatarInitials = initialsFor(getSession()?.user?.name);
        const filteredSorted = (json.data?.tasks || [])
          .filter((t) => t.assigneeUserId === email && t.status !== 'done')
          .map((t) => ({ ...t, due: dueStatusFor(t.dueDate) }))
          // Latest assigned first; updatedAt (else createdAt) stands in for 'assigned at'.
          .sort((a, b) => {
            const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
            const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
            return bTime - aTime;
          });
        const ids = filteredSorted.map((t) => t.id);
        // Use the cached baseline only if it was built for this account.
        const cachedBaseline = seenIdsEmailRef.current === email ? seenIdsRef.current : undefined;
        const storedBaseline = cachedBaseline ?? getSeenAssignedTaskIds(email);
        // First visit: seed the baseline so existing tasks do not all read as new.
        let baseline = storedBaseline;
        if (!baseline) {
          baseline = new Set(ids);
          seedAssignedTaskBaseline(ids, email);
        }
        const mine = filteredSorted.slice(0, MAX_ASSIGNED_ROWS).map((t) => {
          const isNew = !baseline.has(t.id);
          return {
            icon: CheckListIcon,
            iconBg: t.due.urgent ? GREEN_BG : NEUTRAL_BG,
            iconColor: t.due.urgent ? DASHBOARD_COLORS.accentGreen : DASHBOARD_COLORS.textMuted,
            title: t.title,
            metaLabel: 'Task',
            metaProject: t.projectName,
            dueStatus: t.due.label,
            dueStatusColor: t.due.color,
            timestamp: timeAgo(t.updatedAt || t.createdAt),
            avatarInitials,
            isNew,
            // taskId + projectId let TaskRow link straight to the task on the board.
            taskId: t.id,
            projectId: t.projectId,
            ariaLabel: `${isNew ? 'New: ' : ''}${t.title}, Task in ${t.projectName}, ${t.due.label}, opens that task on the Kanban board`,
            // Fires when the row is clicked: persist the acknowledgment and clear the pill now.
            onOpen: () => {
              markAssignedTaskOpened(t.id, email);
              seenIdsRef.current?.add(t.id);
              setAssignedTasks((prev) =>
                prev.map((row) =>
                  row.taskId === t.id ? { ...row, isNew: false, ariaLabel: row.ariaLabel.replace(/^New: /, '') } : row,
                ),
              );
              if (isNew) setAssignedNewCount((count) => Math.max(0, count - 1));
            },
          };
        });
        setAssignedTasks(mine);
        setAssignedStatus('ready');
        // Full-list count of unacknowledged tasks, for the tab badge.
        setAssignedNewCount(ids.filter((id) => !baseline.has(id)).length);
        seenIdsRef.current = baseline;
        seenIdsEmailRef.current = email;
      })
      .catch(() => {
        if (seq !== requestSeqRef.current) return; // superseded by a newer call
        setAssignedStatus('error');
      });
  }, []);

  useEffect(() => {
    loadAssigned();
    window.addEventListener('taskschange', loadAssigned);
    window.addEventListener('projectschange', loadAssigned);
    window.addEventListener('sessionchange', loadAssigned);
    const pollId = window.setInterval(loadAssigned, POLL_INTERVAL_MS);
    return () => {
      window.removeEventListener('taskschange', loadAssigned);
      window.removeEventListener('projectschange', loadAssigned);
      window.removeEventListener('sessionchange', loadAssigned);
      window.clearInterval(pollId);
    };
  }, [loadAssigned]);

  // Same ref pattern as loadAssigned (per-account cache, superseded polls discarded).
  const mentionOpenedRef = useRef(undefined);
  const mentionOpenedEmailRef = useRef(undefined);
  const mentionsRequestSeqRef = useRef(0);

  const loadMentions = useCallback(() => {
    const seq = ++mentionsRequestSeqRef.current;
    const email = getSession()?.user?.email || 'demo@example.com';
    fetchMentions(MAX_MENTIONS_FETCH)
      .then((entries) => {
        if (seq !== mentionsRequestSeqRef.current) return; // superseded by a newer call

        const cachedBaseline = mentionOpenedEmailRef.current === email ? mentionOpenedRef.current : undefined;
        const storedBaseline = cachedBaseline ?? getOpenedMentionIds(email);
        const ids = entries.map((entry) => entry.id);
        // First-visit seed, as in loadAssigned.
        let baseline = storedBaseline;
        if (!baseline) {
          baseline = new Set(ids);
          seedMentionOpenedBaseline(ids, email);
        }

        setMentionRows(
          entries.slice(0, MAX_ROWS).map((entry) => {
            const isNew = !baseline.has(entry.id);
            return {
              icon: MessageIcon,
              iconBg: BLUE_BG,
              iconColor: DASHBOARD_COLORS.accentBluePurpleMention,
              title: `${entry.authorName} mentioned you in "${entry.taskTitle}"`,
              metaLabel: 'Mention',
              metaProject: entry.projectName,
              timestamp: timeAgo(entry.createdAt),
              avatarInitials: initialsFor(entry.authorName),
              isNew,
              // commentId also scrolls to and highlights the exact comment (utils/taskLinks.js).
              taskId: entry.taskId,
              projectId: entry.projectId,
              commentId: entry.id,
              ariaLabel: `${isNew ? 'New: ' : ''}${entry.authorName} mentioned you in ${entry.taskTitle}, ${entry.projectName}, opens that comment on the Kanban board`,
              // Persist the acknowledgment and clear the pill on click.
              onOpen: () => {
                markMentionOpened(entry.id, email);
                mentionOpenedRef.current?.add(entry.id);
                setMentionRows((prev) =>
                  prev.map((row) =>
                    row.commentId === entry.id ? { ...row, isNew: false, ariaLabel: row.ariaLabel.replace(/^New: /, '') } : row,
                  ),
                );
                if (isNew) setMentionsNewCount((count) => Math.max(0, count - 1));
              },
            };
          }),
        );
        setMentionsStatus('ready');
        setMentionsNewCount(ids.filter((id) => !baseline.has(id)).length);
        mentionOpenedRef.current = baseline;
        mentionOpenedEmailRef.current = email;
      })
      .catch(() => {
        if (seq !== mentionsRequestSeqRef.current) return;
        setMentionsStatus('error');
      });
  }, []);

  useEffect(() => {
    loadMentions();
    // 'commentschange' covers comments posted in this tab; polling covers other sessions.
    window.addEventListener('commentschange', loadMentions);
    window.addEventListener('sessionchange', loadMentions);
    const pollId = window.setInterval(loadMentions, POLL_INTERVAL_MS);
    return () => {
      window.removeEventListener('commentschange', loadMentions);
      window.removeEventListener('sessionchange', loadMentions);
      window.clearInterval(pollId);
    };
  }, [loadMentions]);

  useEffect(() => {
    // The initial rows come from the lazy initializer; this effect only subscribes to changes.
    const refresh = () => setRecentViews(buildRecentViewRows());
    window.addEventListener('recentviewschange', refresh);
    window.addEventListener('sessionchange', refresh);
    return () => {
      window.removeEventListener('recentviewschange', refresh);
      window.removeEventListener('sessionchange', refresh);
    };
  }, []);

  const tasks =
    activeTab === 'assigned'
      ? assignedTasks
      : activeTab === 'mentions'
        ? mentionRows
        : recentViews;

  // Only the assigned and mentions tabs fetch; recently viewed reads localStorage.
  const isLoading =
    (activeTab === 'assigned' && assignedStatus === 'loading') ||
    (activeTab === 'mentions' && mentionsStatus === 'loading');
  const isError =
    (activeTab === 'assigned' && assignedStatus === 'error') ||
    (activeTab === 'mentions' && mentionsStatus === 'error');
  const isTrulyEmpty = !isLoading && !isError && tasks.length === 0;

  // Every state renders MAX_ROWS slots so the card height never changes. The truly
  // empty case is one centred block instead.
  let slots = [];
  if (isLoading) {
    slots = [{ type: 'message', text: activeTab === 'mentions' ? 'Loading mentions…' : 'Loading your tasks…' }];
  } else if (isError) {
    slots = [{
      type: 'message',
      text: activeTab === 'mentions' ? "Couldn't load your mentions." : "Couldn't load your tasks.",
      retry: true,
    }];
  } else if (!isTrulyEmpty) {
    slots = tasks.map((task) => ({ type: 'task', task }));
  }
  while (slots.length < MAX_ROWS) slots.push({ type: 'filler' });

  return (
    <section aria-label="For you" className="rounded-[10px] border border-t-[3px] border-[var(--border)] border-t-[var(--accent)] bg-[var(--bg)] px-5 pt-5 pb-2">
      <div className="mb-1">
        <h2 className="m-0 text-base font-bold text-[var(--text-h)]">For you</h2>
        <p className="m-0 mt-0.5 text-[12.5px] text-[var(--text)]">Your work, prioritised for today</p>
      </div>

      <div className="mt-5 mb-[22px] flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]">
        <div role="tablist" aria-label="For you views" className="flex gap-7">
          {TABS.map((tab, index) => {
            const isActive = activeTab === tab.key;
            // Unread count beside the tab label; clears per row as rows are opened.
            const badgeCount = tab.key === 'assigned' ? assignedNewCount : tab.key === 'mentions' ? mentionsNewCount : 0;
            const badgeColor = tab.key === 'mentions' ? DASHBOARD_COLORS.accentBluePurpleMention : DASHBOARD_COLORS.accentGreen;
            const badgeBg = tab.key === 'mentions' ? BLUE_BG : 'var(--accent-bg)';
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`${tabListId}-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`${tabListId}-panel`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                onKeyDown={(event) => {
                  let nextIndex = -1;
                  if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = TABS.length - 1;
                  if (nextIndex !== -1) {
                    event.preventDefault();
                    setActiveTab(TABS[nextIndex].key);
                    tabRefs.current[nextIndex]?.focus();
                  }
                }}
                className={`-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isActive ? 'border-[var(--accent)] text-[var(--text-h)]' : 'border-transparent text-[var(--text)]'
                }`}
              >
                {tab.label}
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} new`}
                    className="inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold"
                    style={{ background: badgeBg, color: badgeColor }}
                  >
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" id={`${tabListId}-panel`} aria-labelledby={`${tabListId}-tab-${activeTab}`}>
      {isTrulyEmpty ? (
        // Centred empty state, the same height as MAX_ROWS rows.
        <div
          role="status"
          className="flex h-80 flex-col items-center justify-center gap-1 px-2 text-center"
        >
          <span className="mb-0.5 flex size-10 items-center justify-center rounded-full bg-[var(--accent-bg)]">
            {(() => {
              const EmptyIcon = EMPTY_TAB_ICON[activeTab];
              return <EmptyIcon size={18} color={DASHBOARD_COLORS.accentGreen} />;
            })()}
          </span>
          <p className="m-0 text-sm font-bold text-[var(--text-h)]">
            {EMPTY_TAB_COPY[activeTab]?.title || 'Nothing here yet'}
          </p>
          <p className="m-0 text-[12.5px] text-[var(--text)]">
            {EMPTY_TAB_COPY[activeTab]?.subtitle || ''}
          </p>
        </div>
      ) : (
      <div className="flex flex-col">
        {slots.map((slot, index) => {
          const showBorder = index !== MAX_ROWS - 1;
          if (slot.type === 'task') {
            const { task } = slot;
            return (
              // task.icon is a component reference, so wrap it for TaskRow.
              <TaskRow
                // commentId/taskId is unique per row; title alone can collide.
                key={task.commentId || task.taskId || task.title}
                {...task}
                icon={({ size, color }) => <task.icon size={size} color={color} />}
                showBorder={showBorder}
              />
            );
          }
          if (slot.type === 'message') {
            // Same structure as TaskRow so the message row has the same height.
            return (
              <div
                key="status-slot"
                role={isError ? 'alert' : 'status'}
                className={`box-border flex h-20 items-center gap-4 px-2 py-3.5 ${showBorder ? 'border-b border-[var(--border)]' : ''}`}
              >
                <span className="size-[34px] flex-none" aria-hidden="true" />
                <div className="min-w-0 flex-auto">
                  <p className="m-0 text-sm font-semibold text-[var(--text-h)]">{slot.text}</p>
                  <p className="m-0 mt-0.5 text-[12.5px] text-[var(--text)]">
                    {slot.retry ? (
                      <button
                        type="button"
                        onClick={activeTab === 'mentions' ? loadMentions : loadAssigned}
                        className="cursor-pointer p-0 text-[12.5px] font-semibold text-[var(--accent)]"
                      >
                        Try again
                      </button>
                    ) : (
                      ' '
                    )}
                  </p>
                </div>
              </div>
            );
          }
          // Faint skeleton row with the same box as a real row, so tabs with fewer items
          // keep the same card height.
          return (
            <div
              key={`filler-${index}`}
              aria-hidden="true"
              className={`box-border flex h-20 items-center gap-4 px-2 py-3.5 opacity-35 ${showBorder ? 'border-b border-[var(--border)]' : ''}`}
            >
              <span className="size-[34px] flex-none rounded-lg bg-[var(--code-bg)]" />
              <div className="min-w-0 flex-auto">
                {/* Same title/subtitle gap as TaskRow. */}
                <span className="block h-2.5 w-[38%] rounded bg-[var(--border)]" />
                <span className="mt-0.5 block h-2 w-[24%] rounded bg-[var(--border)]" />
              </div>
            </div>
          );
        })}
      </div>
      )}
      </div>
    </section>
  );
}