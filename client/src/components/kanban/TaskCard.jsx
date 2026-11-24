/*!
ISC License

Copyright (c) 2022, Lucide Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

*/

import { deadlineState, getDeadline } from '../../utils/deadline.js';
import { initials } from '../../utils/kanban.js';

// Lucide Bug and Sparkles icons (ISC license), rendered locally without a runtime dependency.
export function TaskType({ type }) {
  const bug = type === 'bug';

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs ${
        bug
          ? 'text-[var(--kanban-bug)]'
          : 'text-[var(--kanban-feature)]'
      }`}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={
          bug
            ? 'text-[var(--kanban-bug)]'
            : 'text-[var(--kanban-feature)]'
        }
      >
        {bug ? (
          <>
            <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 0 1 6 0v1M12 20v-9M6 13H2M22 13h-4M3 21a4 4 0 0 0 4-4M21 21a4 4 0 0 1-4-4M3 5a4 4 0 0 1 4 4M21 5a4 4 0 0 0-4 4" />
            <rect
              x="6"
              y="7"
              width="12"
              height="14"
              rx="6"
            />
          </>
        ) : (
          <>
            <path d="m12 3 1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3ZM5 3v4M3 5h4" />
          </>
        )}
      </svg>

      {bug ? 'Bug' : 'Feature'}
    </span>
  );
}

// SPRINT 3 - Distinguish genuinely unassigned tasks
// from tasks with an unavailable or legacy assignee.
function AssigneeBadge({ user, assigneeUserId }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 text-xs text-[var(--text)]">
      {user && (
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] font-semibold"
        >
          {initials(user.name)}
        </span>
      )}

      <span className="min-w-0 break-words">
        <span className="sr-only">
          Assignee:
        </span>

        {user?.name ||
          (assigneeUserId
            ? 'Unavailable assignee'
            : 'Unassigned')}
      </span>
    </span>
  );
}

// SPRINT 3 - Receive task-specific RBAC permissions
// from KanbanBoard.
//
// Permissions default to false so that missing
// permission data does not enable editing.
export default function TaskCard({
  task,
  members,
  now,
  onEdit,
  busy = false,
  dragging = false,
  onDragStart,
  onDragEnd,
  showDeadlineBadges = true,
  canEdit = false,
  canMove = false,
  canAssign = false,
  canDelete = false,
}) {
  const deadline = getDeadline(task, now);
  const state = deadlineState(task, now);

  const dateLabel =
    state === 'done'
      ? deadline.label.replace(
          /^Completed \u00b7 /,
          ''
        )
      : deadline.label;

  // SPRINT 3 - Determine the actions available
  // for this individual task.
  const assignmentOnly = !canEdit && canAssign;

  const readOnly =
    !canEdit &&
    !canAssign &&
    !canDelete &&
    !canMove;

  // SPRINT 3 - Dragging is only available when the
  // user has permission to change the task's status.
  const draggable = !busy && canMove;

  // SPRINT 3 - Resolve the assignee using the
  // registered user's ID rather than name or email.
  const assignee = task.assigneeUserId
    ? members.find(
        (member) =>
          String(member.id) ===
          String(task.assigneeUserId)
      )
    : undefined;

  // SPRINT 3 - Provide accurate action labels
  // based on the user's task permissions.
  const actionLabel = canEdit
    ? 'Edit task'
    : assignmentOnly
      ? 'Assign task'
      : canDelete
        ? 'Manage task'
        : 'View task';

  // SPRINT 3 - Do not display a grab cursor
  // for tasks the user cannot move.
  const cursorClass = busy
    ? 'cursor-wait'
    : draggable
      ? 'cursor-grab active:cursor-grabbing'
      : 'cursor-pointer';

  // SPRINT 3 - Guard the drag event independently
  // of the draggable HTML attribute.
  function handleDragStart(event) {
    if (!draggable) {
      event.preventDefault();
      return;
    }

    onDragStart?.(event);
  }

  return (
    <article
      draggable={draggable}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      className={`kanban-task-card relative ${
        dragging ? 'opacity-50' : ''
      } min-w-0 rounded-lg border-[1.5px] p-4 [overflow-wrap:anywhere] ${
        showDeadlineBadges
          ? `kanban-deadline-${state}`
          : ''
      } ${
        task.type === 'bug'
          ? 'kanban-task-bug'
          : ''
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="min-w-0 flex-1 text-base font-semibold leading-snug">
          {task.title}
        </h4>

        <span className="inline-flex shrink-0">
          <TaskType type={task.type} />
        </span>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
        {task.description}
      </p>

      {/* SPRINT 3 - Explain why some tasks cannot
          be edited or moved by the current user. */}
      {(assignmentOnly || readOnly) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {assignmentOnly && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2 py-1 text-xs text-[var(--text)]">
              <svg
                aria-hidden="true"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="9" cy="8" r="3" />
                <path d="M3 20v-2a6 6 0 0 1 12 0v2" />
                <path d="M16 11h5M18.5 8.5v5" />
              </svg>

              Assignment only
            </span>
          )}

          {readOnly && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2 py-1 text-xs text-[var(--text)]">
              <svg
                aria-hidden="true"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect
                  x="3"
                  y="11"
                  width="18"
                  height="11"
                  rx="2"
                />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>

              Read-only
            </span>
          )}
        </div>
      )}

      <div
        className={`mt-5 grid items-center gap-3 border-t border-[var(--border)] pt-3 ${
          showDeadlineBadges
            ? 'grid-cols-2'
            : 'grid-cols-1'
        }`}
      >
        <div className="min-w-0">
          <AssigneeBadge
            user={assignee}
            assigneeUserId={task.assigneeUserId}
          />
        </div>

        {showDeadlineBadges && (
          <p className="kanban-deadline-label min-w-0 text-right text-xs leading-relaxed">
            {dateLabel}
          </p>
        )}
      </div>

      {/* SPRINT 3 - All authorised project members
          can open task details.

          The modal determines whether the user can
          edit content, change assignments, delete
          the task or simply view its information. */}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (!busy) onEdit(task);
        }}
        aria-label={`${actionLabel}: ${task.title}`}
        title={`${actionLabel}: ${task.title}`}
        className={`absolute inset-0 rounded-lg text-left ${cursorClass}`}
      >
        <span className="sr-only">
          {actionLabel}
        </span>
      </button>
    </article>
  );
}