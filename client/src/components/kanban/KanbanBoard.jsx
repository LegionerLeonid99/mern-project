import { useEffect, useId, useRef, useState } from 'react';
import TaskCard from './TaskCard.jsx';
import { STAGES } from '../../utils/kanban.js';
import {
  KANBAN_TOGGLE_COLUMNS_EVENT,
  isDesktopViewport,
  isInsideOpenPopover,
  isTypingTarget,
} from '../../utils/shortcuts.js';
import { notify } from '../../utils/toasts.js';

// SPRINT 3 - Receive permissions from KanbanPage to control
// task creation, editing, assignment, deletion and drag-and-drop.
const columnButtonClass =
  'kanban-button kanban-button-square text-[var(--text)] enabled:hover:bg-[var(--accent-bg)] enabled:hover:text-[var(--accent)] disabled:opacity-50';

const COLOUR_KEY = [
  { swatch: 'bg-[var(--kanban-green)]', label: 'Feature, a future due date, or a stripe with no deadline warning' },
  { swatch: 'bg-[var(--kanban-yellow)]', label: 'Due today or due soon' },
  { swatch: 'bg-[var(--kanban-red)]', label: 'Bug or overdue' },
  { swatch: 'bg-[var(--text-h)]', label: 'Completed or no due date' },
  { swatch: 'bg-[var(--accent)]', label: 'Focus, valid drop targets, and other interactive highlights' },
  { swatch: 'kanban-priority-low bg-[var(--kanban-priority-ink)]', label: 'Low priority' },
  { swatch: 'kanban-priority-medium bg-[var(--kanban-priority-ink)]', label: 'Medium priority' },
  { swatch: 'kanban-priority-high bg-[var(--kanban-priority-ink)]', label: 'High priority' },
];

export function KanbanColourKey({ buttonClass, buttonRef, allowShortcuts = false }) {
  const id = useId();
  const container = useRef(null);
  const [display, setDisplay] = useState('closed');
  const open = display !== 'closed';

  useEffect(() => {
    if (!open) return;
    function closeOutside(event) {
      if (!container.current?.contains(event.target)) setDisplay('closed');
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setDisplay('closed');
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function showPreview() {
    setDisplay((current) => (current === 'closed' ? 'preview' : current));
  }

  return (
    <div
      ref={container}
      className="relative"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') showPreview();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) {
          setDisplay((current) => (current === 'preview' ? 'closed' : current));
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setDisplay((current) => (current === 'preview' ? 'closed' : current));
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={open ? id : undefined}
        aria-keyshortcuts={allowShortcuts ? 'k' : undefined}
        title={allowShortcuts ? 'Colour key (K)' : undefined}
        onFocus={showPreview}
        onClick={() => setDisplay((current) => (current === 'pinned' ? 'closed' : 'pinned'))}
        className={`${buttonClass} items-center justify-center bg-[var(--bg)] px-2.5 text-[var(--text-h)] hover:bg-[var(--code-bg)]`}
      >
        Colour key
      </button>
      <div id={id} hidden={!open} className="absolute right-0 top-full z-20 w-64 max-w-[calc(100vw-2rem)] pt-1">
        <ul className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text-h)] shadow-lg">
          {COLOUR_KEY.map(({ swatch, label }) => (
            <li key={label} className="flex items-baseline gap-2">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-sm ${swatch}`} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function loadCollapsedColumns(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return Array.isArray(saved) ? saved.filter((id) => STAGES.some((stage) => stage.id === id)) : [];
  } catch {
    return [];
  }
}

export default function KanbanBoard({
  projectId,
  tasks,
  members,
  now,
  onEdit,
  onCreate,
  onMove,
  onAssign,
  hasFilters,
  busy = false,
  feedback,
  onDismissFeedback,
  showWipLimits = true,
  showDeadlineBadges = true,
  allowShortcuts = false,
  mobileShortcuts = false,
  canCreateTasks = false,
  canEditTask = () => false,
  canMoveTask = () => false,
  canAssignTasks = false,
  canDeleteTasks = () => false,
}) {
  const storageKey = `kanban.collapsed-columns.${projectId}`;
  const [collapsedColumns, setCollapsedColumns] = useState(() => loadCollapsedColumns(storageKey));
  const boardId = useId();
  const dragging = useRef(null);
  const suppressClick = useRef(false);
  const [draggedId, setDraggedId] = useState(null);
  const [target, setTarget] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(collapsedColumns));
    } catch {
      // Column toggles remain usable when storage is unavailable.
    }
  }, [storageKey, collapsedColumns]);

  useEffect(() => {
    const onToggleAllColumns = (event) => {
      if (event?.detail?.projectId && event.detail.projectId !== projectId) return;
      if (collapsedColumns.length > 0) {
        setCollapsedColumns([]);
        notify('Expanded all columns.', 'info');
      } else {
        setCollapsedColumns(STAGES.map((stage) => stage.id));
        notify('Collapsed all columns.', 'info');
      }
    };
    window.addEventListener(KANBAN_TOGGLE_COLUMNS_EVENT, onToggleAllColumns);
    return () => window.removeEventListener(KANBAN_TOGGLE_COLUMNS_EVENT, onToggleAllColumns);
  }, [projectId, collapsedColumns]);

  function handleCardKeyDown(event, task) {
    if (!allowShortcuts || (!isDesktopViewport() && !mobileShortcuts)) return;
    if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (busy || isTypingTarget(event.target) || isInsideOpenPopover(event.target)) return;

    const stageIndex = STAGES.findIndex((stage) => stage.id === task.status);
    const nextIndex = stageIndex + (event.key === 'ArrowRight' ? 1 : -1);
    if (stageIndex === -1 || nextIndex < 0 || nextIndex >= STAGES.length) return;

    event.preventDefault();
    if (!canMoveTask(task)) {
      notify('You do not have permission to move this task.', 'error');
      return;
    }

    const nextStageId = STAGES[nextIndex].id;
    Promise.resolve(onMove(task.id, nextStageId)).finally(() => {
      requestAnimationFrame(() => {
        const escapedId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(String(task.id))
            : String(task.id).replace(/"/g, '\\"');
        document.querySelector(`[data-task-card-id="${escapedId}"]`)?.focus();
      });
    });
  }

  function endDrag() {
    dragging.current = null;
    setDraggedId(null);
    setTarget(null);

    // Ignore any click generated when a pointer drag ends.
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  }

  function startDrag(event, task) {
    // SPRINT 3 - Prevent unauthorised users from dragging tasks they cannot move.
    if (busy || !canMoveTask(task)) {
      event.preventDefault();
      return;
    }

    dragging.current = task.id;
    suppressClick.current = true;
    setDraggedId(task.id);

    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-group10-kanban-task', task.id);
    event.dataTransfer.setData('text/plain', task.title);
  }

  function dragOver(event, status) {
    const task = tasks.find((item) => item.id === dragging.current);

    if (busy || !task || !canMoveTask(task)) {
      setTarget(null);
      return;
    }

    event.preventDefault();
    const valid = task.status !== status;
    event.dataTransfer.dropEffect = valid ? 'move' : 'none';
    setTarget(valid ? status : null);
  }

  function drop(event, status) {
    event.preventDefault();
    const task = tasks.find((item) => item.id === dragging.current);
    endDrag();

    if (!busy && task && canMoveTask(task) && task.status !== status) {
      onMove(task.id, status);
    }
  }

  return (
    <div className="kanban-board-grid">
      {STAGES.map((stage) => {
        const columnTasks = tasks.filter((task) => task.status === stage.id);
        const collapsed = collapsedColumns.includes(stage.id);
        const columnId = `${boardId}-${stage.id}`;
        return (
          <section
            key={stage.id}
            aria-labelledby={`${columnId}-heading`}
            className={`min-w-0 rounded-lg ${collapsed ? 'min-h-14' : 'min-h-64'} ${
              target === stage.id ? 'outline-2 outline-offset-4 outline-[var(--accent)] bg-[var(--accent-bg)]' : ''
            }`}
            onDragOver={(event) => dragOver(event, stage.id)}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setTarget(null);
              }
            }}
            onDrop={(event) => drop(event, stage.id)}
          >
            <header className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3 sm:mb-3 sm:pb-2">
              <div className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  aria-controls={`${columnId}-cards`}
                  aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${stage.label}`}
                  title={`${collapsed ? 'Expand' : 'Collapse'} ${stage.label}`}
                  onClick={() =>
                    setCollapsedColumns((current) =>
                      collapsed ? current.filter((id) => id !== stage.id) : [...current, stage.id],
                    )
                  }
                  className={columnButtonClass}
                >
                  <svg
                    aria-hidden="true"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className={collapsed ? '-rotate-90' : undefined}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <h2 id={`${columnId}-heading`} className="min-w-0 !m-0 !text-[11px] !font-semibold uppercase !tracking-[0.6px] !leading-normal">
                  {stage.label}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {(showWipLimits || collapsed) && (
                  <span className="font-mono text-xs text-[var(--text)]">
                    {columnTasks.length}
                    <span className="sr-only"> tasks</span>
                  </span>
                )}
                {!collapsed && canCreateTasks && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!busy && canCreateTasks) {
                        onCreate(stage.id);
                      }
                    }}
                    aria-label={`Add task to ${stage.label}`}
                    title={`Add task to ${stage.label}`}
                    className={columnButtonClass}
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </button>
                )}
              </div>
            </header>
            {collapsed && columnTasks.some(({ id }) => id === feedback?.taskId) && (
              <p role={feedback.error ? 'alert' : 'status'} className="text-xs text-[var(--text)]">
                {feedback.message}
              </p>
            )}
            <div id={`${columnId}-cards`} hidden={collapsed}>
              {!columnTasks.length ? (
                <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text)] sm:p-4">
                  {hasFilters ? 'No matching tasks.' : 'No tasks yet.'}
                </p>
              ) : (
                <ul className="space-y-4 sm:space-y-3">
                  {columnTasks.map((task) => (
                    <li key={task.id} onKeyDown={(event) => handleCardKeyDown(event, task)}>
                      <TaskCard
                        task={task}
                        members={members}
                        now={now}
                        busy={busy}
                        showDeadlineBadges={showDeadlineBadges}
                        onAssign={onAssign}
                        onEdit={(selected) => {
                          if (!suppressClick.current) onEdit(selected);
                        }}
                        dragging={draggedId === task.id}
                        onDragStart={(event) => startDrag(event, task)}
                        onDragEnd={endDrag}
                        canEdit={canEditTask(task)}
                        canMove={canMoveTask(task)}
                        canAssign={canAssignTasks}
                        canDelete={canDeleteTasks(task)}
                      />
                      {feedback?.taskId === task.id && (
                        <div className="mt-2 flex items-center gap-2 px-1 text-xs text-[var(--text)]">
                          <p role={feedback.error ? 'alert' : 'status'} className="min-w-0 flex-1">
                            {feedback.message}
                          </p>
                          <button
                            type="button"
                            aria-label={`Dismiss message for ${task.title}`}
                            title="Dismiss message"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:text-[var(--accent)]"
                            onClick={(event) => {
                              event.currentTarget
                                .closest('li')
                                ?.querySelector('article button')
                                ?.focus();
                              onDismissFeedback();
                            }}
                          >
                            <svg
                              aria-hidden="true"
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="m6 6 12 12M18 6 6 18" />
                            </svg>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
