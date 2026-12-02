import { openTaskOnBoard } from '../../utils/taskLinks';

/**
 * One row of the "For you" feed, shared by all three tabs (Assigned to me, Mentions,
 * Recently viewed); only the data and icon colours differ.
 *
 * - metaLabel, metaProject, dueStatus and avatarInitials are optional. A project
 *   visit has no project or actor, and only tasks have a due date.
 * - showBorder lets the parent drop the divider on the last row.
 * - With a taskId and projectId a click opens that task on the board
 *   (utils/taskLinks.js); a commentId also scrolls to that comment.
 * - isNew shows a "New" pill (text, not colour alone) above the timestamp. It clears
 *   only when the row is opened: onOpen lets the parent persist that and update
 *   its own state at once.
 *
 * The row is a fixed 80px (border-box, divider included) so the "New" pill or a long
 * meta line never makes it taller than the placeholder and empty-state rows in
 * ForYouSection, which use the same h-20.
 */
export default function TaskRow({ icon, iconBg, iconColor, title, metaLabel, metaProject, dueStatus, dueStatusColor, timestamp, avatarInitials, showBorder, ariaLabel, taskId, projectId, commentId, isNew = false, onOpen }) {
  const isTaskLink = metaLabel !== 'Project' && !!taskId && !!projectId;
  const targetHash = isTaskLink ? '#kanban' : metaLabel === 'Project' ? '#projects' : '#tasksitems';

  return (
    <a
      href={targetHash}
      aria-label={ariaLabel}
      className="block"
      onClick={(event) => {
        if (!isTaskLink) return;
        event.preventDefault();
        onOpen?.();
        openTaskOnBoard({ id: taskId, projectId, projectName: metaProject, commentId });
      }}
    >
      <div
        className={`box-border flex h-20 items-center gap-[clamp(10px,3vw,16px)] rounded-lg px-2 py-3.5 ${showBorder ? 'border-b border-[var(--border)]' : ''}`}
      >
        {/* iconBg / iconColor are per-row data, so they stay inline. */}
        <span className="flex size-[34px] flex-none items-center justify-center rounded-lg" style={{ background: iconBg }}>
          {icon({ size: 15, color: iconColor })}
        </span>
        <div className="min-w-0 flex-auto">
          <p className="m-0 truncate text-sm font-semibold text-[var(--text-h)]">{title}</p>
          <p className="m-0 mt-0.5 truncate text-[12.5px] text-[var(--text)]">
            {metaLabel}
            {metaProject && <> · {metaProject}</>}
            {dueStatus && (
              <>
                {' · '}
                {/* dueStatusColor is only passed for overdue tasks. */}
                <span className={dueStatusColor ? 'font-semibold' : 'font-normal'} style={dueStatusColor ? { color: dueStatusColor } : undefined}>
                  {dueStatus}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-none flex-col items-end gap-1">
          {isNew && (
            <span className="rounded-full bg-[var(--accent-bg)] px-1.5 py-px text-[10px] font-bold tracking-[0.3px] text-[var(--accent)] uppercase">
              New
            </span>
          )}
          <div className="flex items-center gap-2.5">
            <span className="text-xs whitespace-nowrap text-[var(--text)]">{timestamp}</span>
            {/* Initials stand in for an avatar image (none exists). Omitted when not given:
                visit-log rows have no actor. */}
            {avatarInitials && (
              <span
                title={avatarInitials}
                className="flex size-7 flex-none items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[10px] font-bold text-[var(--accent)]"
              >
                {avatarInitials}
              </span>
            )}
          </div>
        </div>
      </div>
    </a>
  );
}
