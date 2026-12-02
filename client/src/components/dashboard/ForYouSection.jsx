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

// Icon-chip background colours, matching the wireframe's rgba values
// exactly rather than reusing the flat hex tokens — these are
// deliberately translucent so they sit correctly over the white card.
const GREEN_BG = 'var(--accent-bg)';
const BLUE_BG = 'light-dark(rgba(51,79,215,0.1), rgba(139,180,255,0.16))';
const NEUTRAL_BG = DASHBOARD_COLORS.neutralIconBg;

// Caps how many rows each tab shows at once, and also the row-count every
// tab reserves (see MAX_ROWS below) so the card's height stays constant
// across tabs and load states.
const MAX_ASSIGNED_ROWS = 4;
const MAX_ROWS = 4;
// Mentions are fetched well past what's actually rendered (MAX_ROWS) so the
// unread-count badge on the "Mentions" tab reflects every unopened mention,
// not just whichever ones happen to fit in the 4 displayed rows — matches
// MentionToastWatcher.jsx's own fetch size.
const MAX_MENTIONS_FETCH = 50;

// Same reasoning as RecentActivity.jsx's own POLL_INTERVAL_MS: this app
// has no websocket/push layer, so a task assigned (or a comment posted)
// from a different browser session never reaches an already-open
// dashboard via taskschange/commentschange — those only fire in the tab
// that made the change. This timer is what notices it without a manual
// reload.
const POLL_INTERVAL_MS = 20000;

// Height of one real TaskRow (34px icon + 14px padding top/bottom) — used
// to size the empty-state block below so it fills the same space as
// MAX_ROWS rows would, instead of the card getting shorter when a tab
// has nothing to show.
const ROW_HEIGHT = 80; // keep in sync with TaskRow.jsx's fixed row height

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

// Mirrors TaskWorkspace.jsx's own due-bucket logic (classifyDueStatus isn't
// exported from there, so this is a small standalone reimplementation
// rather than importing the whole workspace component). "Urgent" tasks
// (overdue or due within 7 days) get the green icon highlight, matching
// the wireframe's own distinction between near and far deadlines.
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
 * "For You Feed" + "Task Row Context" user stories (both MVP).
 *
 * "Assigned to me" is real data: GET /api/tasks (same endpoint
 * StatCardsRow.jsx uses) filtered to tasks whose assigneeUserId matches
 * the signed-in user's email and that aren't done yet, across every
 * project, showing the 4 most recently assigned (sorted by
 * updatedAt/createdAt descending — there's no dedicated "assigned at"
 * field — not by due-date urgency, which only drives each row's icon
 * colour). "Recently viewed" is also real now
 * (see loadRecentViews below). "Mentions" is real too: GET
 * /api/dashboard/mentions (see loadMentions below) returns every task
 * comment, across the signed-in user's own projects, whose @-mention
 * names them (the comment composer in TaskModal.jsx's "Comments" section
 * is where a mention is actually written). Clicking a mention opens that
 * exact comment on the task's board (see utils/taskLinks.js's
 * commentId handling).
 *
 * "Recently viewed" is a VISIT log, not a change log — it mixes tasks
 * and projects you've opened, worded "Viewed X ago", never "moved to" /
 * "marked Done" (those describe what someone else did, which belongs to
 * Recent Activity, not to your own browsing history). It also has no
 * avatar chips, since there's no "actor" for a page you looked at. Backed
 * by utils/recentViews.js's localStorage log, which records a view every
 * time a task's edit modal opens on the Kanban board (KanbanPage.jsx) or
 * a project is actually visited (recordProjectVisit(), used across
 * Menu.jsx/Header.jsx/ProjectProgressCard.jsx/KanbanDemo.jsx) — so, like
 * "Assigned to me", this is per-device/per-browser state, not synced
 * across the user's other devices.
 */
// Icon + two-line message shown when a tab has no rows at all (not
// loading, not an error — genuinely empty), one per tab.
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

// Each log entry is either a task view (has projectId → links straight to
// that task on the Kanban board, same as "Assigned to me"'s real rows —
// see TaskRow.jsx) or a project view (metaLabel 'Project' → links to
// #projects instead, same as the old hardcoded rows did). Module-level
// (not a hook) since it's called both from useState's lazy initializer and
// from the 'recentviewschange' event handler below.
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
  // Tab state lives here, not in a parent and not in Context, because
  // nothing outside this section needs to know which tab is active —
  // matches the team's decision to skip Context API since plain
  // useState already covers this app's needs.
  const [activeTab, setActiveTab] = useState('assigned');
  const tabListId = useId();
  const tabRefs = useRef([]);
  const [assignedStatus, setAssignedStatus] = useState('loading'); // loading | ready | error
  const [assignedTasks, setAssignedTasks] = useState([]);
  // Count of currently-assigned tasks not yet opened — badges the
  // "Assigned to me" tab label (green). Separate from assignedTasks.length
  // since that's capped at MAX_ASSIGNED_ROWS; this counts the full list.
  const [assignedNewCount, setAssignedNewCount] = useState(0);
  const [mentionsStatus, setMentionsStatus] = useState('loading'); // loading | ready | error
  const [mentionRows, setMentionRows] = useState([]);
  // Same idea as assignedNewCount, but for the "Mentions" tab (blue).
  const [mentionsNewCount, setMentionsNewCount] = useState(0);
  const [recentViews, setRecentViews] = useState(() => buildRecentViewRows());

  // "New task assigned" indicator (see utils/assignedTaskAlerts.js).
  //
  // The acknowledged-ids baseline is read fresh on every loadAssigned()
  // call (not seeded once and frozen for the whole mount) but — unlike an
  // earlier version of this — is NOT bulk-rewritten with this load's own
  // ids afterward. That earlier version re-wrote the full current list as
  // "seen" on every single load, which meant a task's "New" pill cleared
  // itself on the very next 20s poll whether or not anyone had actually
  // opened it — not what "new until you open it" means. Now the stored
  // baseline only grows two ways: once, as a first-ever-visit seed (see
  // seedAssignedTaskBaseline, below) so nothing that predates this check
  // shows as new; or one id at a time, via markAssignedTaskOpened, fired
  // from TaskRow's onOpen the moment that specific task is actually
  // clicked into. undefined just means "nothing loaded yet in this mount".
  const seenIdsRef = useRef(undefined);
  // Which account seenIdsRef.current actually belongs to. Needed because
  // switching accounts via the Header's "Switch user" feature doesn't
  // remount this component or reset its refs — without this check, the
  // in-memory cache from whichever account loaded last would get reused
  // for a DIFFERENT account's tasks the moment you switch back, even
  // though the on-disk localStorage baseline is correctly scoped per
  // account (see assignedTaskAlerts.js). Switching accounts and switching
  // straight back inside the same page session reproduced exactly this:
  // the cache never invalidated, so the returning account's tasks got
  // compared against the OTHER account's id set and all read as "new".
  const seenIdsEmailRef = useRef(undefined);
  // Guards against two loadAssigned() calls overlapping in flight — e.g.
  // StrictMode's dev-only mount→unmount→remount double-invoke starts two
  // fetches back to back, or a taskschange event fires right next to a
  // POLL_INTERVAL_MS tick. Without this, whichever call resolves FIRST
  // still runs its "mark seen" write (seenIdsRef.current = ...;
  // markAssignedTasksSeen(ids)) immediately, including for a task that
  // was genuinely brand new in that response — so by the time the other,
  // more current call resolves and computes its own isNew, that task
  // already reads as "seen" and its badge never gets to show at all.
  // Each call stamps its own sequence number and only the call matching
  // the latest one issued is allowed to update state or persist anything.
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
          // Latest-assigned first, across every project — not ranked by
          // urgency. There's no dedicated "assigned at" timestamp on a
          // task, so updatedAt (falling back to createdAt) stands in for
          // it; due-urgency still drives each row's own icon colour, just
          // not the ordering.
          .sort((a, b) => {
            const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
            const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
            return bTime - aTime;
          });
        const ids = filteredSorted.map((t) => t.id);
        // The in-memory cache only counts if it was built for THIS same
        // account — see seenIdsEmailRef's comment above. A different
        // (or not-yet-known) account falls through to this account's own
        // localStorage baseline instead of the stale cached one.
        const cachedBaseline = seenIdsEmailRef.current === email ? seenIdsRef.current : undefined;
        const storedBaseline = cachedBaseline ?? getSeenAssignedTaskIds(email);
        // A true first-ever visit (nothing stored, no in-memory cache
        // either): seed the baseline with this fetch's own ids rather
        // than flagging every currently-assigned task "new" before
        // there's been any chance to see it. This is the ONE time the
        // stored baseline gets bulk-written — every other acknowledgment
        // happens one task at a time, via markAssignedTaskOpened below.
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
            // taskId + projectId let TaskRow link straight to this task on
            // the Kanban board instead of the generic #tasksitems page.
            taskId: t.id,
            projectId: t.projectId,
            ariaLabel: `${isNew ? 'New: ' : ''}${t.title}, Task in ${t.projectName}, ${t.due.label}, opens that task on the Kanban board`,
            // Fires the moment this row is actually clicked (see
            // TaskRow.jsx): persists the acknowledgment so the pill stays
            // cleared on future loads, and clears it immediately here
            // too rather than waiting on the next poll.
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
        // Full-list count (not just the MAX_ASSIGNED_ROWS slice rendered)
        // of tasks still not acknowledged, for the tab's badge.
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

  // Mirrors loadAssigned's seenIdsRef/seenIdsEmailRef/requestSeqRef pattern
  // for the same reasons (account-switch cache invalidation, discarding a
  // superseded in-flight poll) — see those refs' comments above.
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
        // Same first-ever-visit seed as loadAssigned — see its comment
        // for why this is the one bulk write, everything else is one id
        // at a time via markMentionOpened (TaskRow's onOpen, below).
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
              // taskId + projectId link straight to that task on the Kanban
              // board (same as "Assigned to me"'s real rows); commentId
              // additionally scrolls to and highlights the exact comment
              // that mentioned this user (see utils/taskLinks.js).
              taskId: entry.taskId,
              projectId: entry.projectId,
              commentId: entry.id,
              ariaLabel: `${isNew ? 'New: ' : ''}${entry.authorName} mentioned you in ${entry.taskTitle}, ${entry.projectName}, opens that comment on the Kanban board`,
              // Fires the moment this row is actually clicked: persists
              // the acknowledgment and clears the pill immediately rather
              // than waiting on the next poll.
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
    // 'commentschange' fires whenever a comment is posted or edited
    // anywhere (see TaskModal.jsx's TaskComments) — a new @-mention
    // should show up here without waiting on a page reload, as long as
    // the comment was posted in this same tab; the poll below catches
    // one posted from a different session.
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
    // The initial rows come from the lazy useState initializer above, not
    // from here (calling setState synchronously in an effect body is
    // flagged by react-hooks/set-state-in-effect — see ForYouSection's
    // loadAssigned/AGENTS.md note on this rule) — this effect only
    // subscribes to later changes.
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

  // Loading/error apply to whichever tab actually fetches (assigned +
  // mentions both do; "Recently viewed" is synchronous localStorage, so it
  // never has either state).
  const isLoading =
    (activeTab === 'assigned' && assignedStatus === 'loading') ||
    (activeTab === 'mentions' && mentionsStatus === 'loading');
  const isError =
    (activeTab === 'assigned' && assignedStatus === 'error') ||
    (activeTab === 'mentions' && mentionsStatus === 'error');
  const isTrulyEmpty = !isLoading && !isError && tasks.length === 0;

  // Always exactly MAX_ROWS slots' worth of height, whatever is being
  // shown — a loading message, an error, or real rows — so the card
  // never changes height (and so never shifts the layout around it) as
  // the tab or the "Assigned to me" fetch's status changes. The truly
  // empty case is handled separately below as one centered block rather
  // than a row of filler slots.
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
    <section aria-label="For you" style={{ background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '20px 20px 8px' }}>
      <div style={{ marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>For you</h2>
        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>Your work, prioritised for today</p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, margin: '20px 0 22px', borderBottom: `1px solid ${DASHBOARD_COLORS.border}` }}>
        <div role="tablist" aria-label="For you views" style={{ display: 'flex', gap: 28 }}>
          {TABS.map((tab, index) => {
            const isActive = activeTab === tab.key;
            // Unread count next to the tab's own label — green for
            // "Assigned to me" (matches the card's own accent), blue for
            // "Mentions" (matches that tab's existing icon colour, see
            // BLUE_BG/accentBluePurpleMention above). Counts clear one at
            // a time as rows are actually opened (TaskRow's onOpen), not
            // on the next poll — see loadAssigned/loadMentions.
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
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, padding: '0 0 10px', marginBottom: -1, border: 'none', borderBottom: `2px solid ${isActive ? DASHBOARD_COLORS.accentGreen : 'transparent'}`, background: 'none', cursor: 'pointer', color: isActive ? DASHBOARD_COLORS.textPrimary : DASHBOARD_COLORS.textMuted }}
              >
                {tab.label}
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} new`}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 17, height: 17, padding: '0 4px', borderRadius: 999, background: badgeBg, color: badgeColor, fontSize: 10.5, fontWeight: 700 }}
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
        // One centered block instead of a blank row — same total height
        // as MAX_ROWS real/filler rows (with only horizontal padding so
        // that height isn't padded taller than the real rows are) so the
        // card stays exactly the same height whether a tab is empty or
        // full, but reads as an actual empty state rather than a task row
        // with nothing in it. MAX_ROWS - 1 accounts for the 1px divider
        // border between each of those rows (none after the last one) —
        // without it this block came out 3px shorter than the real thing.
        <div
          role="status"
          style={{ height: ROW_HEIGHT * MAX_ROWS, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, textAlign: 'center', padding: '0 8px' }}
        >
          <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
            {(() => {
              const EmptyIcon = EMPTY_TAB_ICON[activeTab];
              return <EmptyIcon size={18} color={DASHBOARD_COLORS.accentGreen} />;
            })()}
          </span>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>
            {EMPTY_TAB_COPY[activeTab]?.title || 'Nothing here yet'}
          </p>
          <p style={{ margin: 0, fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>
            {EMPTY_TAB_COPY[activeTab]?.subtitle || ''}
          </p>
        </div>
      ) : (
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {slots.map((slot, index) => {
          const showBorder = index !== MAX_ROWS - 1;
          if (slot.type === 'task') {
            const { task } = slot;
            return (
              // task.icon is a component reference (e.g. CheckListIcon),
              // not an element — wrapping it so TaskRow can call it with
              // its own size/color without every entry above needing JSX
              // syntax.
              <TaskRow
                // commentId (mentions) / taskId (assigned, recently viewed
                // tasks) is unique per row; title alone isn't — two
                // mentions on the same task from the same person would
                // otherwise collide on the same key.
                key={task.commentId || task.taskId || task.title}
                {...task}
                icon={({ size, color }) => <task.icon size={size} color={color} />}
                showBorder={showBorder}
              />
            );
          }
          if (slot.type === 'message') {
            // Mirrors TaskRow's own markup exactly — same icon-spacer size,
            // same two stacked <p> elements at the same font sizes/margins
            // (title line + meta line) — rather than a single shorter line,
            // which rendered visibly shorter than a real task row and was
            // why the card's height (and position) still shifted between
            // load states even after fillerCount was fixed to match row
            // counts: the row count matched, but this one row's own height
            // didn't.
            return (
              <div
                key="status-slot"
                role={isError ? 'alert' : 'status'}
                style={{ boxSizing: 'border-box', height: ROW_HEIGHT, display: 'flex', alignItems: 'center', gap: 16, padding: '14px 8px', borderBottom: showBorder ? `1px solid ${DASHBOARD_COLORS.rowBorder}` : 'none' }}
              >
                <span style={{ width: 34, height: 34, flex: 'none' }} aria-hidden="true" />
                <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary }}>{slot.text}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>
                    {slot.retry ? (
                      <button
                        type="button"
                        onClick={activeTab === 'mentions' ? loadMentions : loadAssigned}
                        style={{ fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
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
          // Unfocusable slot that reproduces a real row's exact
          // padding/border so every tab and every load state takes up the
          // same height instead of the card resizing (and visibly
          // shifting position) as its content changes. Drawn as a faint
          // skeleton (icon chip + two text lines, all at reduced opacity)
          // rather than a blank gap — a run of truly-empty slots below 1-3
          // real rows read as the card having shrunk, even though its
          // total height never actually changes; a muted placeholder shape
          // keeps it reading as "full" the way a tab with all MAX_ROWS
          // slots genuinely occupied does.
          return (
            <div
              key={`filler-${index}`}
              aria-hidden="true"
              style={{ boxSizing: 'border-box', height: ROW_HEIGHT, display: 'flex', alignItems: 'center', gap: 16, padding: '14px 8px', borderBottom: showBorder ? `1px solid ${DASHBOARD_COLORS.rowBorder}` : 'none', opacity: 0.35 }}
            >
              <span style={{ width: 34, height: 34, borderRadius: 8, background: NEUTRAL_BG, flex: 'none' }} />
              <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                {/* Matches the real row's own title/subtitle gap exactly
                    (title's margin: 0, subtitle's margin: '2px 0 0' — see
                    TaskRow.jsx) rather than guessing a value, so a filler
                    row's two bars sit exactly as close together as a real
                    row's two text lines do. */}
                <span style={{ display: 'block', width: '38%', height: 10, borderRadius: 4, background: DASHBOARD_COLORS.rowBorder }} />
                <span style={{ display: 'block', marginTop: 2, width: '24%', height: 8, borderRadius: 4, background: DASHBOARD_COLORS.rowBorder }} />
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