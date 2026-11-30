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
import { useEffect, useId, useRef, useState } from 'react';
import { loadTaskComments, loadTaskPromptRecords } from '../../api/tasks.js';
import { deadlineState, getDeadline } from '../../utils/deadline.js';
import { canonicalAssigneeEmail, findMemberByAssignee, memberEmail } from '../../utils/kanban.js';
import { initials, TASK_PRIORITIES, taskContextMarkdown } from '../../utils/kanban.js';

// Lucide Bug and Sparkles icons (ISC license), rendered locally without a runtime dependency.
export function TaskType({ type }) {
  const bug = type === 'bug';

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs ${
        bug ? 'text-[var(--kanban-bug)]' : 'text-[var(--kanban-feature)]'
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
        className={bug ? 'text-[var(--kanban-bug)]' : 'text-[var(--kanban-feature)]'}
      >
        {bug ? (
          <>
            <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 0 1 6 0v1M12 20v-9M6 13H2M22 13h-4M3 21a4 4 0 0 0 4-4M21 21a4 4 0 0 1-4-4M3 5a4 4 0 0 1 4 4M21 5a4 4 0 0 0-4 4" />
            <rect x="6" y="7" width="12" height="14" rx="6" />
          </>
        ) : (
          <path d="m12 3 1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3ZM5 3v4M3 5h4" />
        )}
      </svg>

      {bug ? 'Bug' : 'Feature'}
    </span>
  );
}

export function TaskPriority({ priority }) {
  const option = TASK_PRIORITIES.find(({ id }) => id === priority);
  if (!option) return null;
  return (
    <span className={`kanban-badge kanban-priority-badge kanban-priority-${option.id} shrink-0`}>
      <span className="sr-only">Priority: </span>
      {option.label}
    </span>
  );
}

export function TaskTypeBadge({ type }) {
  return (
    <span className={`kanban-badge shrink-0 ${
      type === 'bug'
        ? 'border-[var(--kanban-bug)] bg-[color-mix(in_srgb,var(--kanban-bug)_12%,transparent)]'
        : 'border-[var(--kanban-feature)] bg-[color-mix(in_srgb,var(--kanban-feature)_12%,transparent)]'
    }`}>
      <TaskType type={type} />
    </span>
  );
}

export function TaskDeadlineBadge({ state, label }) {
  return <span className={`kanban-badge kanban-deadline-label kanban-deadline-${state} w-fit max-w-full`}>{label}</span>;
}

function findAssignee(members, assigneeUserId) {
  return findMemberByAssignee(members, assigneeUserId);
}

function CardAssignee({ task, members, busy, canAssign, onAssign }) {
  const id = useId();
  const trigger = useRef(null);
  const popover = useRef(null);
  const [open, setOpen] = useState(false);
  const assignee = findAssignee(members, task.assigneeUserId);
  const selectedEmail = canonicalAssigneeEmail(task.assigneeUserId, members);
  const name = assignee?.name ?? (task.assigneeUserId ? 'Unavailable assignee' : 'Unassigned');

  useEffect(() => {
    if (!open) return;
    function position() {
      const anchor = trigger.current.getBoundingClientRect();
      const panel = popover.current;
      const left = Math.max(8, Math.min(anchor.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8));
      const top =
        anchor.bottom + panel.offsetHeight + 12 <= window.innerHeight
          ? anchor.bottom + 4
          : Math.max(8, anchor.top - panel.offsetHeight - 4);
      Object.assign(panel.style, { top: `${top}px`, left: `${left}px` });
    }
    position();
    popover.current.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  function choose(value) {
    popover.current.hidePopover();
    trigger.current.focus({ preventScroll: true });
    if (!busy && canAssign && onAssign && selectedEmail !== value) {
      onAssign(task.id, value || null);
    }
  }

  if (!canAssign || !onAssign) {
    return (
      <div className="flex min-w-0 items-center gap-2 border-l border-[var(--border)] px-3 text-[13px] text-[var(--text)]">
        {assignee && (
          <span
            aria-hidden="true"
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-xs text-[var(--accent)]"
          >
            {initials(assignee.name)}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          <span className="sr-only">Assignee: </span>
          {name}
        </span>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 border-l border-[var(--border)]">
      <button
        ref={trigger}
        id={`task-assignee-${task.id}`}
        type="button"
        popoverTarget={id}
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Change assignee for ${task.title}. Current assignee: ${name}`}
        aria-disabled={busy || undefined}
        onClick={(event) => {
          if (busy && !open) event.preventDefault();
        }}
        className="flex h-full w-full min-w-0 items-center gap-2 rounded-br-md px-3 text-left text-[13px] font-normal text-[var(--text)] hover:bg-[var(--accent-bg)] aria-disabled:opacity-50"
      >
        {assignee && (
          <span
            aria-hidden="true"
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-xs text-[var(--accent)]"
          >
            {initials(assignee.name)}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        aria-label="Choose assignee"
        onToggle={(event) => setOpen(event.newState === 'open')}
        className="fixed inset-auto m-0 max-h-[min(14rem,calc(100dvh-1rem))] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-lg"
      >
        {[{ email: '', name: 'Unassigned' }, ...members].map((member) => {
          const value = memberEmail(member);
          const label = member.name;
          return (
          <button
            key={value}
            type="button"
            aria-current={selectedEmail === value || undefined}
            onClick={() => choose(value)}
            className="flex min-h-8 w-full items-center justify-between gap-2 px-3 text-left text-[13px] text-[var(--text)] hover:bg-[var(--accent-bg)]"
          >
            <span className="min-w-0 break-words">{label}</span>
            {selectedEmail === value && <span aria-hidden="true">✓</span>}
          </button>
          );
        })}
      </div>
    </div>
  );
}

function TaskDescription({ description }) {
  const id = useId();
  const textRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const text = textRef.current;
    const observer = new ResizeObserver(() => {
      const lineHeight = Number.parseFloat(window.getComputedStyle(text).lineHeight);
      setOverflows(text.scrollHeight > Math.ceil(lineHeight * 3));
    });
    observer.observe(text);
    return () => observer.disconnect();
  }, [description]);

  return (
    <div className="min-w-0">
      <p
        id={id}
        ref={textRef}
        className={`text-[13px] leading-relaxed text-[var(--text)] sm:leading-normal ${expanded ? '' : 'line-clamp-3'}`}
      >
        {description}
      </p>
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          className="relative z-[2] min-h-6 rounded-sm text-[13px] font-bold text-[var(--text)] hover:text-[var(--accent)]"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

// SPRINT 3 - Receive task-specific RBAC permissions from KanbanBoard.
export default function TaskCard({
  task,
  members,
  now,
  onEdit,
  onAssign,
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
  const copyPending = useRef(false);
  const [copyStatus, setCopyStatus] = useState(null);
  const copied = Boolean(copyStatus && !copyStatus.pending && !copyStatus.error);
  const [desktopDrag, setDesktopDrag] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const deadline = getDeadline(task, now);
  const state = deadlineState(task, now);
  const dateLabel = deadline.label;

  const assignmentOnly = !canEdit && canAssign;
  const readOnly = !canEdit && !canAssign && !canDelete && !canMove;
  const draggable = !busy && canMove;

  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const updateDesktopDrag = (event) => setDesktopDrag(event.matches);
    query.addEventListener('change', updateDesktopDrag);
    return () => query.removeEventListener('change', updateDesktopDrag);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopyStatus(null), 2000);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  const actionLabel = canEdit
    ? 'Edit task'
    : assignmentOnly
      ? 'Assign task'
      : canDelete
        ? 'Manage task'
        : 'View task';

  function handleDragStart(event) {
    if (!draggable) {
      event.preventDefault();
      return;
    }
    onDragStart?.(event);
    if (!event.defaultPrevented) {
      const card = event.currentTarget.closest('article');
      const bounds = card.getBoundingClientRect();
      event.dataTransfer.setDragImage(card, event.clientX - bounds.left, event.clientY - bounds.top);
    }
  }

  function handleCardDragStart(event) {
    if (event.target.closest('.kanban-drag-handle')) return;
    handleDragStart(event);
  }

  async function copyContext() {
    if (copyPending.current) return;
    copyPending.current = true;
    setCopyStatus({ pending: true, message: 'Copying…' });
    try {
      const clipboard = navigator.clipboard;
      if (!clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      const content = Promise.all([
        loadTaskComments(task.projectId, task.id),
        loadTaskPromptRecords(task.projectId, task.id),
      ]).then(([{ comments }, { records }]) => {
        if (!Array.isArray(comments) || !Array.isArray(records)) {
          throw new Error('The server returned invalid task history.');
        }
        return taskContextMarkdown(task, { comments, records, members });
      });
      if (typeof ClipboardItem === 'function' && clipboard.write) {
        const blob = content.then((markdown) => new Blob([markdown], { type: 'text/plain' }));
        await Promise.all([blob, clipboard.write([new ClipboardItem({ 'text/plain': blob })])]);
      } else {
        await clipboard.writeText(await content);
      }
      setCopyStatus({ message: 'Markdown copied.' });
    } catch (error) {
      setCopyStatus({ error: true, message: `Could not copy Markdown. ${error.message}` });
    } finally {
      copyPending.current = false;
    }
  }

  return (
    <article
      className={`kanban-task-card relative ${dragging ? 'opacity-50' : ''} min-w-0 rounded-lg border-[1.5px] [overflow-wrap:anywhere] ${
        showDeadlineBadges ? `kanban-deadline-${state}` : ''
      } ${task.type === 'bug' ? 'kanban-task-bug' : ''}`}
    >
      <div
        draggable={desktopDrag && draggable}
        onDragStart={handleCardDragStart}
        onDragEnd={onDragEnd}
        className="kanban-task-card-body relative grid gap-2 px-4 py-1.5 sm:gap-1.5 sm:px-3 sm:py-1"
      >
        <div className="grid gap-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-[var(--text)]">
              {task.taskNumber ? `#${String(task.taskNumber).padStart(2, '0')}` : ''}
              {task.githubIssue?.number ? (
                task.githubIssue.url ? (
                  <a
                    href={task.githubIssue.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => event.stopPropagation()}
                    className="relative z-[1] inline-flex min-h-6 items-center rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    GH #{task.githubIssue.number}
                  </a>
                ) : (
                  <span className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 text-[10px] font-medium text-[var(--text)]">
                    GH #{task.githubIssue.number}
                  </span>
                )
              ) : null}
            </span>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
              <TaskPriority priority={task.priority} />
              <div className="flex shrink-0 items-center gap-0.5">
                <TaskTypeBadge type={task.type} />
                {canMove && desktopDrag && (
                  <button
                    type="button"
                    disabled={busy}
                    draggable={draggable}
                    onDragStart={handleDragStart}
                    onClick={() => onEdit(task)}
                    aria-label={`Move task: ${task.title}`}
                    title="Drag to move, or click to change status"
                    className="kanban-drag-handle relative z-[1] -mr-3.5 grid h-8 w-6 shrink-0 place-items-center rounded-sm text-[var(--text)] enabled:hover:text-[var(--accent)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    <svg aria-hidden="true" className="pointer-events-none size-4" viewBox="0 0 16 16" fill="currentColor">
                      <circle cx="6" cy="3" r="1.3" />
                      <circle cx="10" cy="3" r="1.3" />
                      <circle cx="6" cy="8" r="1.3" />
                      <circle cx="10" cy="8" r="1.3" />
                      <circle cx="6" cy="13" r="1.3" />
                      <circle cx="10" cy="13" r="1.3" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
          <h3 className="m-0 text-sm font-semibold leading-snug">{task.title}</h3>
          {task.description && <TaskDescription description={task.description} />}
        </div>
        {(assignmentOnly || readOnly) && (
          <div className="flex flex-wrap items-center gap-2">
            {assignmentOnly && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text)]">
                Assignment only
              </span>
            )}
            {readOnly && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text)]">
                Read-only
              </span>
            )}
          </div>
        )}
        {showDeadlineBadges && <TaskDeadlineBadge state={state} label={dateLabel} />}
        {copyStatus?.error && (
          <p role="alert" className="text-xs">
            {copyStatus.message}
          </p>
        )}
        <button
          type="button"
          data-task-card-id={task.id}
          disabled={busy}
          onClick={() => {
            if (!busy) onEdit(task);
          }}
          aria-label={`${actionLabel}: ${task.title}`}
          title={`${actionLabel}: ${task.title}`}
          className="absolute inset-0 rounded-t-lg text-left enabled:cursor-pointer disabled:cursor-wait"
        >
          <span className="sr-only">{actionLabel}</span>
        </button>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] border-t border-[var(--border)]">
        <button
          type="button"
          disabled={copyStatus?.pending}
          onClick={copyContext}
          aria-label={`Copy Markdown for ${task.title}`}
          title="Copy Markdown"
          className="kanban-button kanban-button-square kanban-task-copy rounded-none rounded-bl-md text-[var(--text)] enabled:hover:bg-[var(--accent-bg)] disabled:opacity-50"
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
          >
            {copied ? <path d="m5 12 4 4L19 6" /> : (
              <>
                <rect x="8" y="8" width="12" height="12" rx="2" />
                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
              </>
            )}
          </svg>
        </button>
        <CardAssignee task={task} members={members} busy={busy} canAssign={canAssign} onAssign={onAssign} />
      </div>
      <p role="status" className="sr-only">
        {copyStatus?.error ? '' : copyStatus?.message}
      </p>
    </article>
  );
}
