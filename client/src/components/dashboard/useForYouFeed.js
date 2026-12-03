import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckListIcon, MessageIcon, ClockIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';
import { authHeaders, getSession } from '../../api/auth';
import { getRecentViews } from '../../utils/recentViews';
import { fetchMentions } from '../../api/dashboard';
import { getSeenAssignedTaskIds, seedAssignedTaskBaseline, markAssignedTaskOpened } from '../../utils/assignedTaskAlerts';
import { getOpenedMentionIds, seedMentionOpenedBaseline, markMentionOpened } from '../../utils/mentionAlerts';

/**
 * Data layer for ForYouSection: loads, polls and maps the three tabs' rows (Assigned to me,
 * Mentions, Recently viewed) and tracks which rows are still "New". ForYouSection only
 * renders what this hook returns.
 */

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

// Translucent icon-chip backgrounds so they sit correctly over the card.
export const GREEN_BG = 'var(--accent-bg)';
export const BLUE_BG = 'light-dark(rgba(51,79,215,0.1), rgba(139,180,255,0.16))';
const NEUTRAL_BG = DASHBOARD_COLORS.neutralIconBg;

// Max rows shown per tab. Every tab reserves this many rows so the card keeps one height.
const MAX_ASSIGNED_ROWS = 4;
export const MAX_ROWS = 4;
// Mentions are fetched past MAX_ROWS so the unread badge counts every unopened mention.
const MAX_MENTIONS_FETCH = 50;

// There is no push layer, so changes made in another session are picked up by polling.
const POLL_INTERVAL_MS = 20000;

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

export default function useForYouFeed() {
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

  return {
    assignedStatus,
    assignedTasks,
    assignedNewCount,
    loadAssigned,
    mentionsStatus,
    mentionRows,
    mentionsNewCount,
    loadMentions,
    recentViews,
  };
}
