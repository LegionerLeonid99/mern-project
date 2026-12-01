// Header bell + dropdown notification panel. Renders the aggregate feed from
// GET /api/dashboard/notifications (mentions, invitations, deadlines, task
// assignments, invitation acceptances), with an unread badge, "mark all read",
// and deep links: task rows open on the Kanban board via openTaskOnBoard,
// invitations go to #invitations, join-accepts to #projects.
// Polls every 60s and refreshes whenever the panel opens. Mounted once, in
// Header.jsx, before the account dropdown — no other component needs this
// state (composition over context, per AGENTS.md).
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchNotifications, markNotificationsSeen } from "../../api/dashboard";
import { openTaskOnBoard } from "../../utils/taskLinks";
import { timeAgo } from "../../utils/activityFeed";
import {
  BellIcon,
  CalendarIcon,
  FolderIcon,
  MessageIcon,
  PlusIcon,
  CheckListIcon,
} from "../dashboard/dashboardIcons";

const REFRESH_MS = 60000;
const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

const TYPE_ICON = {
  mention: MessageIcon,
  invitation: FolderIcon,
  deadline: CalendarIcon,
  assigned: CheckListIcon,
  joined_project: PlusIcon,
};

// Module-scope helper so the click handler doesn't mutate window.location
// inside the component (react-hooks/immutability); taskLinks.js does the same.
function goToHash(hash) {
  window.location.hash = hash;
}

function itemCopy(item) {
  switch (item.type) {
    case "mention":
      return `${item.actorName || "Someone"} mentioned you in "${item.title}"`;
    case "invitation":
      return `${item.actorName || "A project owner"} invited you to join ${item.title}`;
    case "deadline":
      return item.detail === "overdue"
        ? `"${item.title}" is overdue`
        : `"${item.title}" is due within 7 days`;
    case "assigned":
      return `${item.actorName || "Someone"} assigned you "${item.title}"`;
    case "joined_project":
      return `${item.actorName || "Someone"} accepted your invitation to ${item.title}`;
    default:
      return item.title;
  }
}

export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unseenCount, setUnseenCount] = useState(0);
  const [status, setStatus] = useState("loading"); // loading | success | error (first fetch is in flight at mount)
  const wrapRef = useRef(null);

  const load = useCallback(() => {
    fetchNotifications()
      .then((data) => {
        setItems(data.items);
        setUnseenCount(data.unseenCount);
        setStatus("success");
      })
      .catch(() => setStatus("error"));
  }, []);

  // Initial + periodic refresh (same cadence the dashboard cards use; no
  // push infra in this app).
  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  // Close on outside click and Escape; reopen refreshes so the feed is fresh.
  useEffect(() => {
    if (!open) return undefined;
    load();
    function onPointerDown(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, load]);

  async function handleMarkAllRead() {
    try {
      await markNotificationsSeen();
      setItems((current) => current.map((item) => ({ ...item, unread: false })));
      setUnseenCount(0);
    } catch {
      /* next poll will retry; silent is fine for a badge */
    }
  }

  function openItem(item) {
    setOpen(false);
    if (item.type === "invitation") {
      goToHash("#invitations");
      return;
    }
    if (item.type === "joined_project") {
      goToHash("#projects");
      return;
    }
    if (item.taskId && item.projectId) {
      openTaskOnBoard({
        id: item.taskId,
        projectId: item.projectId,
        projectName: item.projectName,
        commentId: item.commentId || undefined,
      });
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={unseenCount ? `Notifications (${unseenCount} unread)` : "Notifications"}
        aria-expanded={open}
        aria-controls="notifications-panel"
        className={`relative flex h-9 w-9 items-center justify-center rounded text-[var(--text)] hover:bg-[var(--code-bg)] ${focusRing}`}
      >
        <BellIcon size={18} color="currentColor" />
        {unseenCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-semibold tabular-nums text-[var(--bg)]"
          >
            {unseenCount > 9 ? "9+" : unseenCount}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notifications-panel"
          role="region"
          aria-label="Notifications"
          className="absolute right-0 top-full z-50 mt-2 w-80 rounded border border-[var(--border)] bg-[var(--bg)] shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
            <span className="text-sm font-semibold text-[var(--text-h)]">Notifications</span>
            {unseenCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className={`inline-flex min-h-6 items-center rounded px-1.5 py-0.5 text-xs text-[var(--accent)] hover:underline ${focusRing}`}
              >
                Mark all as read
              </button>
            )}
          </div>

          {status === "loading" && items.length === 0 && (
            <p className="px-3 py-4 text-sm text-[var(--text)]">Loading notifications…</p>
          )}
          {status === "error" && (
            <div className="px-3 py-4">
              <p role="alert" className="text-sm text-[var(--text-h)]">
                Couldn&apos;t load your notifications.
              </p>
              <button
                type="button"
                onClick={load}
                className={`mt-2 inline-flex min-h-6 items-center rounded px-1.5 py-0.5 text-xs text-[var(--accent)] hover:underline ${focusRing}`}
              >
                Try again
              </button>
            </div>
          )}
          {status !== "error" && !(status === "loading" && items.length === 0) && items.length === 0 && (
            <p className="px-3 py-4 text-sm text-[var(--text)]">
              Nothing new — mentions, deadlines and invitations will show up here.
            </p>
          )}
          {items.length > 0 && (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((item) => {
                const Icon = TYPE_ICON[item.type] || BellIcon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openItem(item)}
                      className={`flex w-full items-start gap-3 border-b border-[var(--border)] px-3 py-2.5 text-left last:border-b-0 hover:bg-[var(--code-bg)] ${focusRing}`}
                    >
                      <span className="mt-0.5 shrink-0">
                        <Icon size={15} color="var(--accent)" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[13px] leading-snug text-[var(--text-h)] ${item.unread ? "font-semibold" : "font-normal"}`}>
                          {itemCopy(item)}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[var(--text)]">
                          {item.projectName ? `${item.projectName} · ` : ""}
                          {item.timestamp ? timeAgo(item.timestamp) : ""}
                        </span>
                      </span>
                      {item.unread && (
                        <span
                          aria-label="Unread"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
