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
import { resolveAssignee } from '../../utils/assignees.js';
import { initials } from '../../utils/kanban.js';
// Lucide Bug and Sparkles icons (ISC license), rendered locally without a runtime dependency.
export function TaskType({ type }) {
  const bug = type === 'bug';
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs ${bug ? 'text-[var(--kanban-bug)]' : 'text-[var(--kanban-feature)]'}`}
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
        className={bug ? 'text-[var(--kanban-bug)]' : 'text-[var(--kanban-feature)]'}
      >
        {bug ? (
          <>
            <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 0 1 6 0v1M12 20v-9M6 13H2M22 13h-4M3 21a4 4 0 0 0 4-4M21 21a4 4 0 0 1-4-4M3 5a4 4 0 0 1 4 4M21 5a4 4 0 0 0-4 4" />
            <rect x="6" y="7" width="12" height="14" rx="6" />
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

function AssigneeBadge({ user }) {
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
        <span className="sr-only">Assignee: </span>
        {user?.name || 'Unassigned'}
      </span>
    </span>
  );
}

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
}) {
  const deadline = getDeadline(task, now);
  const state = deadlineState(task, now);
  const dateLabel =
    state === 'done' ? deadline.label.replace(/^Completed \u00b7 /, '') : deadline.label;
  return (
    <article
      draggable={!busy}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={`kanban-task-card relative ${dragging ? 'opacity-50' : ''} min-w-0 rounded-lg border-[1.5px] p-4 [overflow-wrap:anywhere] ${showDeadlineBadges ? `kanban-deadline-${state}` : ''} ${task.type === 'bug' ? 'kanban-task-bug' : ''}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="min-w-0 flex-1 text-base font-semibold leading-snug">{task.title}</h4>
        <span className="inline-flex shrink-0">
          <TaskType type={task.type} />
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">{task.description}</p>
      <div
        className={`mt-5 grid items-center gap-3 border-t border-[var(--border)] pt-3 ${
          showDeadlineBadges ? 'grid-cols-2' : 'grid-cols-1'
        }`}
      >
        <div className="min-w-0">
          <AssigneeBadge user={resolveAssignee(task.assigneeUserId, members)} />
        </div>
        {showDeadlineBadges && (
          <p className="kanban-deadline-label min-w-0 text-right text-xs leading-relaxed">
            {dateLabel}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => onEdit(task)}
        aria-label={`Edit task: ${task.title}`}
        className={`no-press-scale absolute inset-0 rounded-lg text-left ${busy ? 'cursor-wait' : 'cursor-grab active:cursor-grabbing'}`}
      >
        <span className="sr-only">Open task details</span>
      </button>
    </article>
  );
}
