import TaskCard from './TaskCard.jsx';
import { STAGES } from '../../utils/kanban.js';
export default function KanbanBoard({
  tasks,
  members,
  now,
  onEdit,
  onCreate,
  hasFilters,
  busy = false,
  feedback,
  onDismissFeedback,
}) {
  return (
    <div className="grid w-full min-w-[960px] grid-cols-4 gap-6">
      {STAGES.map((stage) => {
        const columnTasks = tasks.filter((task) => task.status === stage.id);
        return (
          <section key={stage.id} aria-labelledby={`stage-${stage.id}`} className="min-w-0">
            <header className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 id={`stage-${stage.id}`} className="text-base font-semibold uppercase">
                {stage.label}
              </h3>
              <div className="flex items-center gap-2">
                <span
                  className="font-mono text-xs text-[var(--text)]"
                  aria-label={`${columnTasks.length} tasks`}
                >
                  {columnTasks.length}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onCreate(stage.id)}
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
              </div>
            </header>
            {!columnTasks.length ? (
              <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text)]">
                {hasFilters ? 'No matching tasks.' : 'No tasks yet.'}
              </p>
            ) : (
              <ul className="space-y-4">
                {columnTasks.map((task) => (
                  <li key={task.id}>
                    <TaskCard task={task} members={members} now={now} onEdit={onEdit} busy={busy} />
                    {feedback?.taskId === task.id && (
                      <div className="mt-2 flex items-center gap-2 px-1 text-xs text-[var(--text)]">
                        <p role="status" className="min-w-0 flex-1">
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
          </section>
        );
      })}
    </div>
  );
}
