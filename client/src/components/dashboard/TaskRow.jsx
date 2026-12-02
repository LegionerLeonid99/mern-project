import { DASHBOARD_COLORS } from './dashboardColors';
import { openTaskOnBoard } from '../../utils/taskLinks';

/**
 * A single row in the "For you" feed — covers the "Task Row Context"
 * user story (MVP). Kept as its own component because the same row
 * shape is reused across all three tabs (Assigned to me / Mentions /
 * Recently viewed) and across four different row kinds (tasks,
 * comments/mentions, replies, and now visit-log entries), just with
 * different data and icon colours passed in.
 *
 * metaLabel ("Task", "Comment", "Mention", "Reply", "Project") and
 * dueStatus are both optional rather than hardcoded, because only
 * actual task rows have a due date. metaProject is also optional now —
 * a "Recently viewed" row for a project itself (not a task inside one)
 * has nothing to put there, so the meta line falls back to just
 * metaLabel on its own rather than printing a dangling "·".
 *
 * avatarInitials is optional too: visit-log rows in "Recently viewed"
 * show only a timestamp, no avatar, so the avatar chip is skipped
 * entirely rather than rendering an empty circle.
 *
 * showBorder lets the parent (ForYouSection) skip the border on the
 * last row in each list, matching the wireframe exactly rather than
 * relying on a CSS :last-child rule that could silently stop matching
 * if the markup structure changes later.
 *
 * When a row carries a real taskId + projectId, clicking it goes straight
 * to that task on the Kanban board (selects its project and auto-opens
 * its edit modal — see utils/taskLinks.js) instead of the generic
 * #tasksitems/#projects page link. A mention row also carries a
 * commentId, which scrolls to and highlights that exact comment once the
 * task's modal opens, rather than just landing on the task in general.
 *
 * isNew (set on "Assigned to me" rows via utils/assignedTaskAlerts.js, and
 * on "Mentions" rows via utils/mentionAlerts.js — see ForYouSection.jsx)
 * renders a small "New" pill stacked above the timestamp/avatar column: a
 * labeled badge, not a bare colour dot, so it still reads without relying
 * on colour alone. Deliberately its own stacked column rather than sitting
 * inline next to the title — putting it in the title row (which has its
 * own `flex: '1 1 auto'`) pushed the pill to the title line's top edge
 * while the timestamp/avatar stayed vertically centered in the whole row,
 * visibly higher than them.
 *
 * isNew only clears once the row is actually opened, not on the next
 * poll/reload — onOpen (optional) is ForYouSection's hook for that: it
 * fires right alongside the openTaskOnBoard() navigation below, so the
 * parent can both persist the acknowledgment (markAssignedTaskOpened /
 * markMentionOpened) and update its own isNew state immediately, rather
 * than waiting for the next fetch to notice.
 */
// Fixed 80px row (border-box, includes the divider) so a row with the "New"
// pill or a long meta line is never taller than a filler/empty-state row —
// ForYouSection's ROW_HEIGHT must stay in sync with this.
export default function TaskRow({ icon, iconBg, iconColor, title, metaLabel, metaProject, dueStatus, dueStatusColor, timestamp, avatarInitials, showBorder, ariaLabel, taskId, projectId, commentId, isNew = false, onOpen }) {
  const isTaskLink = metaLabel !== 'Project' && !!taskId && !!projectId;
  const targetHash = isTaskLink ? '#kanban' : metaLabel === 'Project' ? '#projects' : '#tasksitems';

  return (
    <a
      href={targetHash}
      aria-label={ariaLabel}
      style={{ display: 'block' }}
      onClick={(event) => {
        if (!isTaskLink) return;
        event.preventDefault();
        onOpen?.();
        openTaskOnBoard({ id: taskId, projectId, projectName: metaProject, commentId });
      }}
    >
      <div style={{ boxSizing: 'border-box', height: 80, display: 'flex', alignItems: 'center', gap: 'clamp(10px, 3vw, 16px)', padding: '14px 8px', borderBottom: showBorder ? `1px solid ${DASHBOARD_COLORS.rowBorder}` : 'none', borderRadius: 8 }}>
        <span style={{ width: 34, height: 34, borderRadius: 8, background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          {icon({ size: 15, color: iconColor })}
        </span>
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {metaLabel}
            {metaProject && <> · {metaProject}</>}
            {dueStatus && (
              <>
                {' · '}
                {/* dueStatusColor is only passed for the overdue case
                    ("due yesterday") — every other due status stays the
                    same neutral grey as the rest of the line. */}
                <span style={{ color: dueStatusColor || DASHBOARD_COLORS.textFaint, fontWeight: dueStatusColor ? 600 : 400 }}>
                  {dueStatus}
                </span>
              </>
            )}
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flex: 'none' }}>
          {isNew && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: 0.3,
                color: DASHBOARD_COLORS.accentGreen,
                background: 'var(--accent-bg)',
                borderRadius: 999,
                padding: '1px 6px',
              }}
            >
              New
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: DASHBOARD_COLORS.textFaint, whiteSpace: 'nowrap' }}>{timestamp}</span>
            {/* Two-letter initials stand in for a real avatar image, which
                doesn't exist yet — there's no user/profile-photo data to
                pull from at this stage. Only rendered when provided: the
                "Recently viewed" visit-log rows have no actor, so they
                show just the timestamp. */}
            {avatarInitials && (
              <span title={avatarInitials} style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', color: 'var(--accent)', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                {avatarInitials}
              </span>
            )}
          </div>
        </div>
      </div>
    </a>
  );
}