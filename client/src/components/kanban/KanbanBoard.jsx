import { useRef, useState } from 'react';
import TaskCard from './TaskCard.jsx';
import { STAGES } from '../../utils/kanban.js';

// SPRINT 3 - Receive permissions from KanbanPage to control
// task creation, editing, assignment, deletion and drag-and-drop.
export default function KanbanBoard({
  tasks,
  members,
  now,
  onEdit,
  onCreate,
  onMove,
  hasFilters,
  busy = false,
  feedback,
  onDismissFeedback,
  showWipLimits = true,
  showDeadlineBadges = true,
  canCreateTasks = false,
  canEditTask = () => false,
  canMoveTask = () => false,
  canAssignTasks = false,

  // SPRINT 3 - Deletion permission is checked per task.
  canDeleteTasks = () => false,
}) {
  const dragging = useRef(null);
  const suppressClick = useRef(false);
  const [draggedId, setDraggedId] = useState(null);
  const [target, setTarget] = useState(null);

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
    // SPRINT 3 - Prevent unauthorised users from
    // dragging tasks they cannot edit.
    if (busy || !canMoveTask(task)) {
      event.preventDefault();
      return;
    }

    dragging.current = task.id;
    suppressClick.current = true;
    setDraggedId(task.id);

    event.dataTransfer.effectAllowed = 'move';

    event.dataTransfer.setData(
      'application/x-group10-kanban-task',
      task.id
    );

    event.dataTransfer.setData(
      'text/plain',
      task.title
    );
  }

  function dragOver(event, status) {
    const task = tasks.find(
      (item) => item.id === dragging.current
    );

    // SPRINT 3 - Only highlight valid drop targets
    // when the user has permission to move the task.
    if (busy || !task || !canMoveTask(task)) {
      setTarget(null);
      return;
    }

    event.preventDefault();

    const valid = task.status !== status;

    event.dataTransfer.dropEffect = valid
      ? 'move'
      : 'none';

    setTarget(valid ? status : null);
  }

  function drop(event, status) {
    event.preventDefault();

    const task = tasks.find(
      (item) => item.id === dragging.current
    );

    endDrag();

    // SPRINT 3 - Recheck permissions before changing
    // a task's status.
    if (
      !busy &&
      task &&
      canMoveTask(task) &&
      task.status !== status
    ) {
      onMove(task.id, status);
    }
  }

  return (
    <div className="grid w-full min-w-[960px] grid-cols-4 gap-6">
      {STAGES.map((stage) => {
        const columnTasks = tasks.filter(
          (task) => task.status === stage.id
        );

        return (
          <section
            key={stage.id}
            aria-labelledby={`stage-${stage.id}`}
            className={`min-h-64 min-w-0 rounded-lg ${
              target === stage.id
                ? 'outline-2 outline-offset-4 outline-[var(--accent)] bg-[var(--accent-bg)]'
                : ''
            }`}
            onDragOver={(event) =>
              dragOver(event, stage.id)
            }
            onDragLeave={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget
                )
              ) {
                setTarget(null);
              }
            }}
            onDrop={(event) =>
              drop(event, stage.id)
            }
          >
            <header className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3
                id={`stage-${stage.id}`}
                className="text-base font-semibold uppercase"
              >
                {stage.label}
              </h3>

              <div className="flex items-center gap-2">
                {showWipLimits && (
                  <span
                    className="font-mono text-xs text-[var(--text)]"
                    aria-label={`${columnTasks.length} tasks`}
                  >
                    {columnTasks.length}
                  </span>
                )}

                {/* SPRINT 3 - Only users with create_tasks
                    permission can see the Add Task button. */}
                {canCreateTasks && (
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)]"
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

            {!columnTasks.length ? (
              <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text)]">
                {hasFilters
                  ? 'No matching tasks.'
                  : 'No tasks yet.'}
              </p>
            ) : (
              <ul className="space-y-4">
                {columnTasks.map((task) => (
                  <li key={task.id}>
                    {/* SPRINT 3 - Pass task-specific
                        permissions to each TaskCard.

                        All authorised project members
                        can still open task details.

                        Editing, dragging and deletion
                        depend on the user's permissions
                        and the task's current assignee. */}
                    <TaskCard
                      task={task}
                      members={members}
                      now={now}
                      busy={busy}
                      showDeadlineBadges={
                        showDeadlineBadges
                      }
                      onEdit={(selected) => {
                        if (!suppressClick.current) {
                          onEdit(selected);
                        }
                      }}
                      dragging={draggedId === task.id}
                      onDragStart={(event) =>
                        startDrag(event, task)
                      }
                      onDragEnd={endDrag}
                      canEdit={canEditTask(task)}
                      canMove={canMoveTask(task)}
                      canAssign={canAssignTasks}

                      // SPRINT 3 - Resolve the deletion
                      // permission for this specific task.
                      canDelete={canDeleteTasks(task)}
                    />

                    {feedback?.taskId === task.id && (
                      <div className="mt-2 flex items-center gap-2 px-1 text-xs text-[var(--text)]">
                        <p
                          role={
                            feedback.error
                              ? 'alert'
                              : 'status'
                          }
                          className="min-w-0 flex-1"
                        >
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
                              ?.querySelector(
                                'article button'
                              )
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
          </section>
        );
      })}
    </div>
  );
}