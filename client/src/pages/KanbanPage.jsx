import '../components/kanban/kanban.css';
import { useEffect, useId, useRef, useState } from 'react';
import KanbanBoard, { KanbanColourKey } from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import { TaskPriority, TaskType } from '../components/kanban/TaskCard.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { canonicalAssigneeEmail, EMPTY_FILTERS, findMemberByAssignee, memberEmail, STAGES, localDate } from '../utils/kanban.js';
import { dateParts, deadlineState, getDeadline } from '../utils/deadline.js';
import * as api from '../api/tasks.js';
import { getSession } from '../api/auth.js';
import { filterTasks, hasTaskFilters } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';
import { recordProjectVisit } from '../utils/recentProjects.js';
import { recordView } from '../utils/recentViews.js';
import useDialog from '../utils/useKanbanDialog.js';

const VIEWS = [
  { id: 'board', label: 'Kanban Board' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'milestones', label: 'Milestones' },
];
const headerButtonClass = 'inline-flex h-8 rounded-md border border-[var(--border-strong)] text-[13px] font-semibold sm:h-9';
const filledButtonClass = 'kanban-primary kanban-filled-button';
const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const DATE_LABEL = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const deadlineTextClass = {
  done: 'text-[var(--kanban-due-safe)]',
  overdue: 'text-[var(--kanban-due-overdue)]',
  today: 'text-[var(--kanban-due-warning)]',
  soon: 'text-[var(--kanban-due-warning)]',
};

function MilestoneDialog({ milestone, tasks, onSave, onDelete, onClose, canEdit = false }) {
  const dialogRef = useDialog();
  const id = useId();
  const pending = useRef(false);
  const cancelRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [titleError, setTitleError] = useState('');
  const [draft, setDraft] = useState({
    title: milestone?.title ?? '',
    description: milestone?.description ?? '',
    targetDate: milestone?.targetDate ?? '',
    taskIds: milestone?.taskIds ?? [],
  });
  const taskOptions = new Map((milestone?.linkedTasks ?? []).map((task) => [task._id, task]));
  for (const task of tasks) taskOptions.set(task.id, task);
  const formClass = 'w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-h)]';
  const actionClass = `${headerButtonClass} items-center px-3 disabled:opacity-50`;
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  async function submit(event) {
    event.preventDefault();
    if (!canEdit) return;
    if (pending.current) return;
    if (!confirming && !draft.title.trim()) {
      setTitleError('Enter a milestone title.');
      event.currentTarget.elements.title.focus();
      return;
    }

    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (confirming) await onDelete(milestone._id);
      else await onSave(milestone?._id, draft);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function cancel() {
    if (pending.current) return;
    if (confirming) {
      setConfirming(false);
      setError('');
    } else onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-heading`}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <h2 id={`${id}-heading`}>
            {confirming ? 'Delete milestone' : milestone ? (canEdit ? 'Edit milestone' : 'View milestone') : 'Add milestone'}
          </h2>
          {confirming ? (
            <p className="break-words text-sm">
              Delete <strong>{milestone.title}</strong> permanently? Project tasks will be kept.
            </p>
          ) : (
            <>
              <label className="block space-y-1 text-sm">
                <span>Title (required)</span>
                <input
                  name="title"
                  autoFocus
                  maxLength={200}
                  aria-required="true"
                  aria-invalid={!!titleError}
                  aria-describedby={titleError ? `${id}-title-error` : undefined}
                  value={draft.title}
                  readOnly={!canEdit}
                  onChange={(event) => {
                    setDraft({ ...draft, title: event.target.value });
                    setTitleError('');
                  }}
                  className={formClass}
                />
              </label>
              {titleError && <p id={`${id}-title-error`} role="alert" className="text-sm">{titleError}</p>}
              <label className="block space-y-1 text-sm">
                <span>Description (optional)</span>
                <textarea
                  rows={3}
                  maxLength={10000}
                  value={draft.description}
                  readOnly={!canEdit}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  className={formClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Target date (optional)</span>
                <input
                  type="date"
                  value={draft.targetDate}
                  disabled={!canEdit}
                  onChange={(event) => setDraft({ ...draft, targetDate: event.target.value })}
                  className={formClass}
                />
              </label>
              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm font-semibold">Related tasks</legend>
                {taskOptions.size === 0 ? (
                  <p className="text-sm text-[var(--text)]">No tasks available in this project.</p>
                ) : (
                  <ul className="max-h-44 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] px-2">
                    {Array.from(taskOptions, ([taskId, task]) => (
                      <li key={taskId}>
                        <label className="flex min-h-9 items-center gap-2 px-1 py-1 text-sm">
                          <input
                            type="checkbox"
                            checked={draft.taskIds.includes(taskId)}
                            disabled={!canEdit}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setDraft((current) => ({
                                ...current,
                                taskIds: checked
                                  ? [...current.taskIds, taskId]
                                  : current.taskIds.filter((item) => item !== taskId),
                              }));
                            }}
                            className="shrink-0 appearance-auto"
                          />
                          <span className="min-w-0 break-words">{task.title}{task.archived ? ' (Archived)' : ''}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            </>
          )}
          {error && <p role="alert" className="text-sm">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {canEdit && milestone && !confirming && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setConfirming(true);
                }}
                className={`${actionClass} mr-auto text-[var(--kanban-bug)]`}
              >
                Delete
              </button>
            )}
            <button ref={cancelRef} type="button" onClick={cancel} className={actionClass}>
              {canEdit ? 'Cancel' : 'Close'}
            </button>
            {canEdit && (
              <button type="submit" className={`${actionClass} ${filledButtonClass}`}>
                {busy ? (confirming ? 'Deleting…' : 'Saving…') : confirming ? 'Delete milestone' : 'Save milestone'}
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

function ProjectMilestones({ projectId, tasks, canEdit = false }) {
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [completionPending, setCompletionPending] = useState(null);
  const [completionError, setCompletionError] = useState(null);
  const completionLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    api.loadMilestones(projectId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setResult({ status: 'success', items });
      },
      (failure) => {
        if (!controller.signal.aborted) setResult({ status: 'error', message: failure.message });
      },
    );
    return () => controller.abort();
  }, [projectId, attempt]);

  async function saveMilestone(id, fields) {
    const saved = await api.saveMilestone(projectId, id, fields);
    setResult((current) => ({
      ...current,
      items: id ? current.items.map((item) => item._id === id ? saved : item) : [...current.items, saved],
    }));
    setNotice(id ? 'Milestone updated.' : 'Milestone created.');
  }

  async function deleteMilestone(id) {
    await api.deleteMilestone(projectId, id);
    setResult((current) => ({ ...current, items: current.items.filter((item) => item._id !== id) }));
    setNotice('Milestone deleted.');
  }

  async function changeCompletion(milestone, complete) {
    if (completionLock.current) return;
    const { _id } = milestone;
    completionLock.current = true;
    setCompletionPending(_id);
    setCompletionError(null);
    setNotice('');
    try {
      await saveMilestone(_id, {
        status: complete ? 'complete' : 'incomplete',
      });
    } catch (error) {
      setCompletionError({ id: _id, message: error.message });
    } finally {
      completionLock.current = false;
      setCompletionPending(null);
    }
  }

  const buttonClass = `${headerButtonClass} items-center px-3`;
  const total = result.items?.length ?? 0;
  const completed = result.items?.filter((milestone) => milestone.status === 'complete').length ?? 0;
  const percent = total ? Math.round((completed / total) * 100) : 0;

  return (
    <section aria-label="Project milestones">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Milestones</h3>
          {result.status === 'success' && (
            <p className="text-sm tabular-nums text-[var(--text)]">
              {completed} of {total} milestones complete ({percent}%)
            </p>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setNotice('');
              setEditing({ milestone: null });
            }}
            disabled={result.status !== 'success'}
            aria-label="Add milestone"
            title="Add milestone"
            className={`${headerButtonClass} ${filledButtonClass} inline-flex h-8 w-8 items-center justify-center p-0 disabled:opacity-50 sm:h-9 sm:w-auto sm:px-3`}
          >
            <svg aria-hidden="true" className="size-4 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            <span className="hidden sm:inline">Add Milestone</span>
          </button>
        )}
      </div>
      {result.status === 'success' && (
        <progress
          aria-label="Project milestone completion"
          max={100}
          value={percent}
          className="mb-4 block h-2 w-full appearance-none overflow-hidden rounded-full bg-[var(--border)] [&::-moz-progress-bar]:bg-[var(--kanban-green)] [&::-webkit-progress-bar]:bg-[var(--border)] [&::-webkit-progress-value]:bg-[var(--kanban-green)]"
        />
      )}
      <p role="status" className="sr-only">{notice}</p>
      {result.status === 'loading' && <p role="status" className="text-sm">Loading milestones…</p>}
      {result.status === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">{result.message}</p>
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              setResult({ status: 'loading' });
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {result.status === 'success' && (
        result.items.length ? (
          <ul className="space-y-3">
            {result.items.map((milestone) => {
              const target = dateParts(milestone.targetDate);
              const linkedTasks = milestone.linkedTasks ?? [];
              const done = linkedTasks.filter((task) => task.status === 'done').length;
              const complete = milestone.status === 'complete';
              const updating = completionPending === milestone._id;
              return (
                <li
                  key={milestone._id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)]"
                >
                  <div className={`relative grid gap-3 rounded-t-lg p-4 [overflow-wrap:anywhere] sm:p-5 ${updating ? '' : 'hover:bg-[var(--accent-bg)]'}`}>
                    <button
                      type="button"
                      aria-label={`${canEdit ? 'Edit' : 'View'} ${milestone.title}`}
                      className="absolute inset-0 z-10 w-full rounded-t-lg"
                      disabled={updating}
                      onClick={() => {
                        setNotice('');
                        setEditing({ milestone });
                      }}
                    />
                    <div className="flex items-start justify-between gap-4">
                      <h4 className="min-w-0 text-base font-semibold">{milestone.title}</h4>
                      <span
                        aria-hidden="true"
                        className={`min-h-6 shrink-0 text-sm font-medium text-[var(--text)] ${updating ? 'opacity-50' : ''}`}
                      >
                        {canEdit ? 'Edit' : 'View'}
                      </span>
                    </div>
                    {milestone.description && <p className="whitespace-pre-wrap text-sm text-[var(--text)]">{milestone.description}</p>}
                    <p className="text-sm text-[var(--text)]">
                      {complete ? 'Complete' : 'Incomplete'}
                      {target && <> · Target: <time dateTime={milestone.targetDate}>{DATE_LABEL.format(target.date)}</time></>}
                    </p>
                    <div className="space-y-1">
                      <h5 className="text-sm font-semibold tabular-nums text-[var(--text-h)]">
                        Related tasks · {done}/{linkedTasks.length} done
                      </h5>
                      {linkedTasks.length ? (
                        <ul className="space-y-1 text-sm text-[var(--text)]">
                          {linkedTasks.map((task) => (
                            <li key={task._id}>
                              {task.title} · {STAGES.find((stage) => stage.id === task.status)?.label ?? task.status}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-[var(--text)]">No related tasks</p>
                      )}
                    </div>
                  </div>
                  <label className="block border-t border-[var(--border)] px-4 py-2 has-[:enabled]:cursor-pointer sm:px-5">
                    <span className="flex min-h-9 min-w-0 items-center gap-2 text-sm text-[var(--text-h)] [overflow-wrap:anywhere]">
                      <input
                        type="checkbox"
                        aria-label={`Mark ${milestone.title} complete`}
                        checked={complete}
                        disabled={!canEdit || completionPending !== null}
                        onChange={(event) => changeCompletion(milestone, event.target.checked)}
                        className="size-4 shrink-0 accent-[var(--kanban-green)]"
                      />
                      <span>Mark {milestone.title} complete</span>
                      <span role="status" className="w-12 shrink-0 whitespace-nowrap text-xs text-[var(--text)]">
                        {updating ? 'Saving…' : ''}
                      </span>
                    </span>
                    {completionError?.id === milestone._id && (
                      <span role="alert" className="block text-sm">{completionError.message}</span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-sm text-[var(--text)]">No milestones in this project yet.</p>
        )
      )}
      {editing && (
        <MilestoneDialog
          milestone={editing.milestone}
          tasks={tasks}
          onSave={saveMilestone}
          onDelete={deleteMilestone}
          onClose={() => setEditing(null)}
          canEdit={canEdit}
        />
      )}
    </section>
  );
}

function CalendarTaskCard({ task, assignee, projectName, now, onOpen, busy }) {
  const dueColor = deadlineTextClass[deadlineState(task, now)] ?? 'text-[var(--text)]';
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onOpen(task)}
      className="flex w-full flex-col items-start gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 py-1.5 text-left [overflow-wrap:anywhere] enabled:hover:bg-[var(--accent-bg)] disabled:opacity-50"
    >
      <span className="flex flex-wrap items-center gap-1">
        <TaskType type={task.type} />
        <TaskPriority priority={task.priority} />
      </span>
      <span className="w-full text-xs font-semibold text-[var(--text-h)]">{task.title}</span>
      {projectName ? (
        <span className="w-full text-xs text-[var(--text)]">
          <span className="font-medium text-[var(--text-h)]">{projectName}</span>
          {' · '}{STAGES.find((stage) => stage.id === task.status)?.label ?? task.status}
        </span>
      ) : (
        <span className="w-full text-xs text-[var(--text)]">
          <span className="sr-only">Assignee: </span>
          {assignee || 'Unassigned'}
        </span>
      )}
      <span className={`w-full text-xs ${dueColor}`}>{getDeadline(task, now).label}</span>
    </button>
  );
}

function UndatedTasksDialog({ tasks, memberNames, onClose, onEdit, busy }) {
  const dialogRef = useDialog();
  const titleId = useId();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 id={titleId}>Tasks without a due date</h2>
        <button
          type="button"
          aria-label="Close tasks without a due date"
          onClick={onClose}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-[var(--text)] hover:text-[var(--text-h)]"
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      {tasks.length ? (
        <ul className="divide-y divide-[var(--border)]">
          {tasks.map((task) => {
            const details = [memberNames.get(task.assigneeUserId), task.description?.trim()].filter(Boolean);
            return (
              <li key={task.id} className="flex min-w-0 items-center justify-between gap-3 py-2">
                <span title={[task.title, ...details].join(' · ')} className="min-w-0 truncate text-sm">
                  <strong className="font-bold">{task.title}</strong>
                  {details.length > 0 && <span className="font-normal text-[var(--text)]">{` · ${details.join(' · ')}`}</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Edit ${task.title}`}
                  disabled={busy}
                  onClick={() => onEdit(task)}
                  className="min-h-6 shrink-0 text-sm font-bold text-[var(--text-h)] enabled:hover:underline disabled:opacity-50"
                >
                  Edit
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-[var(--text)]">No matching incomplete tasks without a due date.</p>
      )}
    </dialog>
  );
}

function ProjectCalendar({ tasks, members = [], projectNames, now, onEdit, onOpenTask = onEdit, onAddTask, busy }) {
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [showUndated, setShowUndated] = useState(false);
  const headingId = useId();
  const monthLabel = MONTH_LABEL.format(month);
  const monthKey = localDate(month).slice(0, 7);
  const today = localDate(now);
  const tasksByDate = new Map();
  const memberNames = new Map();
  for (const member of members) {
    const email = memberEmail(member);
    if (email) memberNames.set(email, member.name);
    if (member.userId) memberNames.set(String(member.userId), member.name);
  }
  const undatedTasks = [];

  for (const task of tasks) {
    if (!dateParts(task.dueDate)) {
      if (projectNames || task.status !== 'done') undatedTasks.push(task);
    } else if (task.dueDate.startsWith(monthKey + '-')) {
      const dayTasks = tasksByDate.get(task.dueDate) ?? [];
      dayTasks.push(task);
      tasksByDate.set(task.dueDate, dayTasks);
    }
  }

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (month.getDay() + 6) % 7;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const weekCount = Math.ceil((firstWeekday + lastDay) / 7);
  const mobileDateGroups = [...tasksByDate.entries()].sort(([first], [second]) => first.localeCompare(second));
  function moveMonth(offset) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  const controlClass = `${headerButtonClass} ${filledButtonClass} items-center justify-center hover:opacity-90`;
  const arrowClass = `${controlClass} w-8 sm:w-9`;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full md:w-auto">
          <h3 id={headingId} className="text-base font-semibold" aria-live="polite">{monthLabel}</h3>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setShowUndated(true)}
            className="mt-1 text-left text-xs text-[var(--text)] underline underline-offset-2 hover:text-[var(--text-h)]"
          >
            {undatedTasks.length} matching {projectNames ? 'assigned' : 'incomplete'} {undatedTasks.length === 1 ? 'task has' : 'tasks have'} no due date.
          </button>
        </div>
        <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-start">
          <div className="flex items-center gap-2">
            <button type="button" className={arrowClass} aria-label="Previous month" onClick={() => moveMonth(-1)}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button type="button" className={`${controlClass} px-3`} onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}>Current month</button>
            <button type="button" className={arrowClass} aria-label="Next month" onClick={() => moveMonth(1)}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
          {onAddTask && (
            <button type="button" disabled={busy} onClick={() => onAddTask()} aria-label="Add task" title="Add task" className={`${controlClass} h-8 w-8 p-0 disabled:opacity-50 md:hidden`}>
              <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          )}
        </div>
      </div>
      <div role="region" aria-label="Monthly calendar list" className="md:hidden">
        {mobileDateGroups.length ? (
          <ol className="space-y-4">
            {mobileDateGroups.map(([dateKey, dayTasks]) => {
              const date = new Date(`${dateKey}T00:00:00`);
              return (
                <li key={dateKey} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                  <h4 className="border-b border-[var(--border)] pb-2 text-sm font-semibold text-[var(--text-h)]">
                    <time dateTime={dateKey}>{DATE_LABEL.format(date)}</time>
                  </h4>
                  <ul className="mt-3 space-y-2">
                    {dayTasks.map((task) => (
                      <li key={task.id}>
                        <CalendarTaskCard
                          task={task}
                          assignee={memberNames.get(task.assigneeUserId)}
                          projectName={projectNames?.get(task.projectId)}
                          now={now}
                          onOpen={onOpenTask}
                          busy={busy}
                        />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        ) : (
          <p role="status" className="rounded-lg border border-dashed border-[var(--border)] p-4 text-sm text-[var(--text)]">
            No tasks with due dates in this month.
          </p>
        )}
      </div>
      <div role="region" aria-label="Monthly calendar" tabIndex={0} className="hidden overflow-x-auto rounded-lg border border-[var(--border)] md:block">
        <table aria-labelledby={headingId} className="w-full min-w-[49rem] table-fixed border-collapse text-left">
          <thead className="bg-[var(--code-bg)]">
            <tr>
              {WEEKDAYS.map((day) => (
                <th key={day} scope="col" className="border-b border-[var(--border)] p-2 text-xs font-semibold text-[var(--text-h)]">
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: weekCount }, (_, week) => (
              <tr key={week} className="h-24">
                {WEEKDAYS.map((weekday, column) => {
                  const day = week * 7 + column - firstWeekday + 1;
                  const cellClass = 'border border-[var(--border)] p-2 align-top';
                  if (day < 1 || day > lastDay) return <td key={weekday} className={cellClass} />;
                  const date = new Date(year, monthIndex, day);
                  const dateKey = localDate(date);
                  const dayTasks = tasksByDate.get(dateKey);
                  return (
                    <td key={weekday} className={`relative ${cellClass}`}>
                      {onAddTask && <button
                        type="button"
                        disabled={busy}
                        aria-label={`Add task due ${DATE_LABEL.format(date)}`}
                        onClick={() => onAddTask(dateKey)}
                        className="absolute inset-0 w-full enabled:hover:bg-[var(--accent-bg)]"
                      />}
                      <time
                        dateTime={dateKey}
                        aria-current={dateKey === today ? 'date' : undefined}
                        className={`pointer-events-none relative inline-flex h-6 min-w-6 items-center justify-center rounded-full text-xs tabular-nums ${dateKey === today ? filledButtonClass : 'text-[var(--text-h)]'}`}
                      >
                        <span aria-hidden="true">{day}</span>
                        <span className="sr-only">{DATE_LABEL.format(date)}</span>
                      </time>
                      {dayTasks && (
                        <ul className="mt-1 space-y-1">
                          {dayTasks.map((task) => (
                            <li key={task.id} className="relative">
                              <CalendarTaskCard
                                task={task}
                                assignee={memberNames.get(task.assigneeUserId)}
                                projectName={projectNames?.get(task.projectId)}
                                now={now}
                                onOpen={onOpenTask}
                                busy={busy}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showUndated && (
        <UndatedTasksDialog
          tasks={undatedTasks}
          memberNames={memberNames}
          onClose={() => setShowUndated(false)}
          onEdit={onEdit}
          busy={busy}
        />
      )}
    </section>
  );
}

export function PersonalCalendar() {
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const now = new Date();

  useEffect(() => {
    if (!getSession()?.token) {
      window.location.replace('#login');
      return;
    }
    const controller = new AbortController();
    api.loadPersonalCalendar(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ status: 'success', ...data });
      },
      (error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) window.location.replace('#login');
        else setResult({ status: 'error', message: error.message });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function saveTask(fields) {
    try {
      const saved = await api.updatePersonalCalendarTask(editing.projectId, editing.id, fields);
      setResult((current) => ({
        ...current,
        tasks: current.tasks.flatMap((task) =>
          task.id !== saved.id ? [task] : saved.assignedToViewer ? [saved] : [],
        ),
      }));
      setEditing(null);
      setNotice('Task updated.');
      window.dispatchEvent(new Event('taskschange'));
    } catch (error) {
      if (error.status === 401) window.location.replace('#login');
      throw error;
    }
  }

  const projects = result.projects ?? [];
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  const tasks = result.tasks ?? [];
  const visibleTasks = filterTasks(tasks, filters, now);
  const team = projects.find(({ id }) => id === editing?.projectId)?.members ?? [];
  const currentAssignee = editing?.assigneeUserId;
  const editorTeam = currentAssignee && !findMemberByAssignee(team, currentAssignee)
    ? [...team, { id: currentAssignee, email: currentAssignee, name: result.viewerName }]
    : team;

  return (
    <section className="prototype-kanban" aria-labelledby="personal-calendar-title">
      <header className="mb-6 space-y-3">
        <nav aria-label="Personal Calendar breadcrumb">
          <ol className="m-0 flex list-none items-center gap-1.5 p-0 text-xs text-[var(--text)]">
            <li><a href="#home" className="rounded-sm hover:text-[var(--text-h)] hover:underline">Home</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-semibold text-[var(--text-h)]">Calendar</li>
          </ol>
        </nav>
        <div>
          <h1 id="personal-calendar-title" className="!m-0 !text-2xl/8 !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]/9">
            Personal Calendar
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">See what’s due across your projects and plan your work in one place.</p>
        </div>
      </header>
      <p role="status" className="sr-only">{notice}</p>
      {result.status === 'loading' && <p role="status" className="text-sm">Loading assigned tasks…</p>}
      {result.status === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">{result.message}</p>
          <button type="button" className={`${headerButtonClass} items-center px-3`} onClick={() => {
            setResult({ status: 'loading' });
            setAttempt((value) => value + 1);
          }}>Retry</button>
        </div>
      )}
      {result.status === 'success' && (
        <>
          <TaskFilters filters={filters} projects={projects} onChange={setFilters} />
          {!visibleTasks.length && (
            <p role="status" className="mb-4 rounded-md border border-[var(--border)] p-3 text-sm">
              {tasks.length ? 'No assigned tasks match these filters.' : 'No tasks are assigned to you yet.'}
            </p>
          )}
          <ProjectCalendar
            tasks={visibleTasks}
            projectNames={projectNames}
            now={now}
            onOpenTask={(task) => {
              recordProjectVisit(task.projectId, projectNames.get(task.projectId));
              window.location.hash = '#kanban?view=board';
            }}
            onEdit={(task) => {
              setNotice('');
              setEditing(task);
            }}
          />
        </>
      )}
      {editing && (
        <TaskModal task={editing} stages={STAGES} team={editorTeam} onSave={saveTask} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function readView() {
  const [route, query] = window.location.hash.slice(1).split('?');
  const view = new URLSearchParams(query).get('view');
  return route.toLowerCase() === 'kanban' && VIEWS.some(({ id }) => id === view)
    ? view
    : 'board';
}

function ViewIcon({ view }) {
  return <svg aria-hidden="true" className="size-4 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {view === 'board' ? <><rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="10" rx="1" /><rect x="17" y="4" width="4" height="13" rx="1" /></> : view === 'calendar' ? <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></> : <><path d="M5 21V4m0 1h11l-2 4 2 4H5" /></>}
  </svg>;
}

function KanbanViewControls({ id, view, onSelectView, onAddTask, busy, children }) {
  const tabs = useRef([]);
  const buttonClass = `${headerButtonClass} w-8 items-center justify-center p-0 sm:w-auto sm:px-3.5`;

  function navigateTabs(event, index) {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (index + VIEWS.length - 1) % VIEWS.length; break;
      case 'ArrowRight': next = (index + 1) % VIEWS.length; break;
      case 'Home': next = 0; break;
      case 'End': next = VIEWS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    onSelectView(VIEWS[next].id);
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy || view === 'milestones'}
        onClick={onAddTask}
        className={`${buttonClass} ${filledButtonClass} enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <svg aria-hidden="true" className="size-4 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        <span className="sr-only sm:not-sr-only">Add Task</span>
      </button>
      <span aria-hidden="true" className="h-6 border-l border-[var(--border-strong)]" />
      <div role="tablist" aria-label="Project views" className="flex flex-wrap items-center gap-2">
        {VIEWS.map(({ id: key, label }, index) => (
          <button
            key={key}
            ref={(element) => { tabs.current[index] = element; }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-controls={`${id}-panel-${key}`}
            aria-selected={view === key}
            tabIndex={view === key ? 0 : -1}
            onClick={() => onSelectView(key)}
            onKeyDown={(event) => navigateTabs(event, index)}
            className={`${buttonClass} kanban-view-button ${view === key ? filledButtonClass : 'bg-[var(--bg)] hover:bg-[var(--code-bg)]'}`}
          >
            <ViewIcon view={key} />
            <span className="sr-only sm:not-sr-only">{label}</span>
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

const ROLE_BADGE_TYPES = {
  owner: 'owner',
  'project manager': 'manager',
  developer: 'developer',
  'senior developer': 'developer',
  'junior developer': 'junior-developer',
  designer: 'designer',
  'ui designer': 'designer',
  tester: 'tester',
  observer: 'member',
  member: 'member',
};

function ProjectRoleBadge({ role }) {
  const roleKey = String(role || 'Member').trim().toLowerCase();
  const badgeType = ROLE_BADGE_TYPES[roleKey] || 'member';
  const label = roleKey === 'ui designer'
    ? 'UI Designer'
    : roleKey.replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <span className={`kanban-role-badge kanban-role-${badgeType} inline-flex items-center rounded-md border p-1 font-mono text-xs/4`}>
      {label}
    </span>
  );
}

export function KanbanHeading({ projectName, showBreadcrumb, currentUserRole, mobileProjectSwitcher }) {
  return (
    <header className="mb-6 space-y-3">
      {(showBreadcrumb || currentUserRole) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {showBreadcrumb && (
            <nav aria-label="Kanban breadcrumb">
              <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
                <li>
                  <a
                    href="#projects"
                    className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Projects
                  </a>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                    {projectName || 'Project'}
                  </span>
                </li>
              </ol>
            </nav>
          )}
          {currentUserRole && (
            <div className="ml-auto flex items-center gap-2 text-xs text-[var(--text)]">
              Your project role:
              <ProjectRoleBadge role={currentUserRole} />
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex w-full items-center gap-2">
            <h1 className="!m-0 min-w-0 [overflow-wrap:anywhere] !text-2xl/8 !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]/9">{projectName || 'Project'}</h1>
            {mobileProjectSwitcher}
          </div>
          <p className="mt-1 text-xs text-[var(--text)]">
            Organise project tasks, track deadlines, and see work move through each stage.
          </p>
        </div>
      </div>
    </header>
  );
}

function ProjectSwitcher({ projectId, projects, onSelectProject, compact = false }) {
  const [open, setOpen] = useState(false);
  const optionsId = useId();
  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event) {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={() => setOpen((value) => !value)}
        aria-label={compact ? 'Switch project' : undefined}
        title={compact ? 'Switch project' : undefined}
        className={compact
          ? 'inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
          : `${headerButtonClass} ${filledButtonClass} items-stretch overflow-hidden shadow-2xs transition-opacity hover:opacity-90`}
      >
        {compact ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" /></svg>
        ) : <><span className="flex items-center px-3.5">Switch Projects</span><span className="flex w-9 shrink-0 items-center justify-center border-l border-[var(--border-strong)]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></span></>}
      </button>
      <ul
        id={optionsId}
        hidden={!open}
        aria-label="Projects"
        className="absolute right-0 z-20 mt-1.5 max-h-64 w-56 list-none overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg)] p-0 py-1 shadow-[var(--shadow)]"
      >
        {projects.map((project) => (
          <li key={project.id}>
            <button
              type="button"
              aria-current={project.id === projectId ? 'true' : undefined}
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
                onSelectProject(project.id);
              }}
              className="flex min-h-9 w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)]"
            >
              <span className="min-w-0 break-words">{project.name}</span>
              {project.id === projectId && <span className="text-[var(--accent)]">Current</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Project identity and members belong to the parent project page.
// SPRINT 3 - Receive project-specific RBAC permissions.
export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
  permissions = [],
  currentUserRole = '',
  showBreadcrumb = false,
}) {
  if (!projectId) {
    return <p>Select a project to view its Kanban board.</p>;
  }

  return (
    <ProjectKanban
      key={projectId}
      projectId={projectId}
      projectName={projectName}
      members={members}
      projects={projects}
      onSelectProject={onSelectProject}
      permissions={permissions}
      currentUserRole={currentUserRole}
      showBreadcrumb={showBreadcrumb}
    />
  );
}

function ProjectKanban({
  projectId,
  projectName,
  members,
  projects,
  onSelectProject,
  permissions,
  currentUserRole,
  showBreadcrumb,
}) {
  const [prefs] = usePreferences();
  const [board, setBoard] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  const lock = useRef(false);
  const active = useRef(false);

  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [view, setView] = useState(readView);
  const viewId = useId();
  const panelRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [now, setNow] = useState(() => new Date());

  // SPRINT 4 - New assignments use email; legacy userId values remain readable until migration.
  const session = getSession();

  const currentUserId = String(session?.user?.id || session?.user?._id || '');
  const currentUserEmail = String(session?.user?.email || '').trim().toLowerCase();

  // SPRINT 3 - Permissions come from the project backend.
  const hasPermission = (permission) =>
    Array.isArray(permissions) &&
    permissions.includes(permission);

  const canCreateTasks = hasPermission('create_tasks');
  const canEditAllTasks = hasPermission('edit_all_tasks');
  const canEditOwnTasks = hasPermission('edit_own_tasks');
  const canAssignTasks = hasPermission('assign_tasks');

  // SPRINT 3 - Separate deleting any task from deleting own tasks.
  const canDeleteTasks = hasPermission('delete_tasks');
  const canDeleteOwnTasks = hasPermission('delete_own_tasks');

  // SPRINT 3 - Contributors can edit deliverables without
  // permission to change project settings.
  const canEditDeliverables = hasPermission('edit_deliverables');

  function isOwnTask(task) {
    if (!task || !task.assigneeUserId) return false;
    const assignee = String(task.assigneeUserId);
    return Boolean(
      (currentUserId && assignee === currentUserId) ||
        (currentUserEmail && canonicalAssigneeEmail(assignee, members) === currentUserEmail) ||
        (currentUserEmail && assignee.trim().toLowerCase() === currentUserEmail),
    );
  }

  // SPRINT 3 - Managers can edit any task.
  // Contributors can edit only their assigned tasks.
  function canEditTask(task) {
    return Boolean(
      task &&
      (
        canEditAllTasks ||
        (canEditOwnTasks && isOwnTask(task))
      )
    );
  }

  // SPRINT 3 - Check deletion permission for each task.
  function canDeleteTask(task) {
    return Boolean(
      task &&
      (
        canDeleteTasks ||
        (canDeleteOwnTasks && isOwnTask(task))
      )
    );
  }

  // Moving a task changes its status, so content-edit
  // permission is required.
  function canMoveTask(task) {
    return canEditTask(task);
  }

  const canEditModalContent = editing
    ? editing.task
      ? canEditTask(editing.task)
      : canCreateTasks
    : false;

  useEffect(() => {
    function syncView() {
      setView(readView());
    }
    window.addEventListener('hashchange', syncView);
    return () => window.removeEventListener('hashchange', syncView);
  }, []);

  function selectView(nextView) {
    setView(nextView);
    const [route, query] = window.location.hash.slice(1).split('?');
    if (route.toLowerCase() !== 'kanban') return;
    const params = new URLSearchParams(query);
    params.set('view', nextView);
    window.location.hash = `kanban?${params}`;
  }

  function createTask(status = 'todo', dueDate = '') {
    if (lock.current || !canCreateTasks) return;
    setFeedback(null);
    setEditing({ task: null, status, dueDate });
  }

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();

    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;

        setBoard(data);
        setLoadError('');

        try {
          // Dashboard widgets link straight to a specific task via sessionStorage.
          const pendingTaskId = sessionStorage.getItem('kanban_pending_open_task');
          if (pendingTaskId) {
            sessionStorage.removeItem('kanban_pending_open_task');
            const match = data.tasks.find((task) => task.id === pendingTaskId);
            if (match) {
              setEditing({ task: match });
              recordView({
                type: 'task',
                id: match.id,
                title: match.title,
                subtitle: projectName,
                projectId,
              });
            }
          } else if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
            sessionStorage.removeItem('kanban_pending_new_task');
            if (canCreateTasks) {
              setEditing({ task: null, status: 'todo' });
            }
          }
        } catch {
          // Ignore storage errors.
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(error.message);
        }
      });

    return () => {
      active.current = false;
      controller.abort();
    };
  }, [projectId, attempt, projectName, canCreateTasks]);

  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || view === 'milestones' || lock.current || !canCreateTasks) return;
      setFeedback(null);
      setEditing({
        task: null,
        status: 'todo',
      });
    };

    window.addEventListener('kanban:new-task', onNewTaskShortcut);
    return () => window.removeEventListener('kanban:new-task', onNewTaskShortcut);
  }, [board, view, canCreateTasks]);
  async function mutate(operation, confirm) {
    if (lock.current) {
      throw new Error(
        'Please wait for the current save to finish.'
      );
    }

    lock.current = true;
    setSaving(true);
    setFeedback(null);

    try {
      const result = await operation();

      if (active.current) {
        confirm(result);
      }

      return result;
    } finally {
      lock.current = false;

      if (active.current) {
        setSaving(false);
      }
    }
  }

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);

    window.addEventListener('focus', refresh);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  async function saveTask(fields, promptRecord = null) {
    if (!editing) {
      throw new Error('No task is currently selected.');
    }

    const previous = editing.task;

    // SPRINT 3 - Observers cannot create tasks.
    if (!previous && !canCreateTasks) {
      throw new Error(
        'You do not have permission to create tasks.'
      );
    }

    let permittedFields = {};

    if (previous) {
      const editableContentFields = [
        'title',
        'description',
        'type',
        'status',
        'priority',
        'dueDate',
      ];

      // SPRINT 3 - Only submit content changes when
      // this user can edit the selected task.
      if (canEditTask(previous)) {
        for (const key of editableContentFields) {
          if (!Object.hasOwn(fields, key)) {
            continue;
          }

          const oldValue = previous[key] ?? null;
          const newValue = fields[key] ?? null;

          if (oldValue !== newValue) {
            permittedFields[key] = fields[key];
          }
        }
      }

      // SPRINT 3 - Assignment is independent of
      // permission to edit task content.
      if (
        canAssignTasks &&
        Object.hasOwn(fields, 'assigneeUserId')
      ) {
        const oldAssignee = String(
          previous.assigneeUserId || ''
        );

        const newAssignee = String(
          fields.assigneeUserId || ''
        );

        if (oldAssignee !== newAssignee) {
          permittedFields.assigneeUserId =
            fields.assigneeUserId || null;
        }
      }

      if (!canEditTask(previous) && !canAssignTasks) {
        throw new Error(
          'You do not have permission to edit this task.'
        );
      }

      if (Object.keys(permittedFields).length === 0 && !promptRecord) {
        setEditing(null);
        return previous;
      }
    } else {
      permittedFields = { ...fields };

      if (!canAssignTasks) {
        delete permittedFields.assigneeUserId;
      }
    }

    return mutate(
      async () => {
        let task;
        if (previous && Object.keys(permittedFields).length === 0) task = previous;
        else task = previous
          ? await api.updateTask(projectId, previous.id, permittedFields)
          : await api.createTask(projectId, permittedFields);

        if (!promptRecord) return task;
        const record = await api.saveTaskPromptRecord(projectId, task.id, null, promptRecord);
        return {
          ...task,
          context: record.briefing,
          contextTool: record.tool || null,
          contextUpdatedAt: record.updatedAt || record.createdAt,
        };
      },
      (task) => {
        setBoard((current) => ({
          ...current,
          tasks: previous
            ? current.tasks.map((item) =>
                item.id === task.id ? task : item
              )
            : [...current.tasks, task],
        }));

        setFeedback({
          taskId: task.id,
          message: previous
            ? 'Task saved.'
            : 'Task created.',
        });

        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      }
    );
  }

  async function moveTask(id, status) {
    const previous = board?.tasks.find(
      (task) => task.id === id
    );

    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    ) {
      return;
    }

    // SPRINT 3 - Only authorised users can move tasks.
    if (!canMoveTask(previous)) {
      setFeedback({
        taskId: id,
        error: true,
        message:
          'You do not have permission to move this task.',
      });

      return;
    }

    try {
      const request = mutate(
        () =>
          api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) =>
              item.id === id ? task : item
            ),
          }));

          setFeedback({
            taskId: id,
            message: `Moved to ${
              STAGES.find(
                (stage) => stage.id === task.status
              )?.label || task.status
            }.`,
          });

          window.dispatchEvent(
            new Event('taskschange')
          );
        }
      );

      setFeedback({
        taskId: id,
        message: 'Saving status...',
      });

      await request;
    } catch (error) {
      if (active.current) {
        setFeedback({
          taskId: id,
          error: true,
          message: `${error.message} Task remains in ${
            STAGES.find(
              (stage) => stage.id === previous.status
            )?.label || previous.status
          }. Drag again to retry.`,
        });
      }
    }
  }
  async function assignTask(id, assigneeUserId) {
    if (lock.current) return;
    if (!canAssignTasks) {
      setFeedback({
        taskId: id,
        error: true,
        message: 'You do not have permission to assign tasks.',
      });
      return;
    }
    try {
      await mutate(
        () => api.updateTask(projectId, id, { assigneeUserId }),
        (task) => {
          const hadFocus = document.activeElement?.id === `task-assignee-${id}`;
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));
          setFeedback({ taskId: id, message: 'Assignee updated.' });
          window.dispatchEvent(new Event('taskschange'));
          if (hadFocus) {
            requestAnimationFrame(() => {
              if (active.current && !document.getElementById(`task-assignee-${id}`)) {
                panelRef.current?.focus();
              }
            });
          }
        },
      );
    } catch (error) {
      if (active.current) setFeedback({ taskId: id, error: true, message: error.message });
    }
  }

  function deleteTask(id) {
    const selectedTask = board?.tasks.find((task) => String(task.id) === String(id));

    if (!canDeleteTask(selectedTask)) {
      return Promise.reject(new Error('You do not have permission to delete this task.'));
    }

    return mutate(
      () => api.deleteTask(projectId, id),
      () => removeTaskFromBoard(id, 'Task deleted.'),
    );
  }

  function archiveTask(id) {
    const selectedTask = board?.tasks.find((task) => String(task.id) === String(id));
    if (selectedTask?.status !== 'done') {
      return Promise.reject(new Error('Only completed tasks can be archived.'));
    }
    if (!canEditTask(selectedTask)) {
      return Promise.reject(new Error('You do not have permission to archive this task.'));
    }
    return mutate(
      async () => {
        const updated = await api.updateTask(projectId, id, { archived: true });
        if (updated.archived !== true) throw new Error('The server did not confirm the archive.');
      },
      () => removeTaskFromBoard(id, 'Task archived.'),
    );
  }

  function removeTaskFromBoard(id, message) {
    setBoard((current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== id),
    }));
    setEditing(null);
    setFeedback({ taskId: null, message });
    window.dispatchEvent(new Event('taskschange'));
  }
  function saveDeliverable(group) {
    // SPRINT 3 - All contributors can edit deliverables.
    // Observers cannot.
    if (!canEditDeliverables) {
      return Promise.reject(
        new Error(
          'You do not have permission to edit deliverables.'
        )
      );
    }

    return mutate(
      () =>
        api.saveDeliverable(
          projectId,
          group.type,
          group.links
        ),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) =>
            anchor.type === saved.type
              ? saved
              : anchor
          ),
        }));
      }
    );
  }

  function edit(task) {
    if (lock.current) return;

    // SPRINT 3 - Observers may open tasks in view mode.
    if (!hasPermission('view_tasks')) return;

    setFeedback(null);
    setEditing({ task });
    // Logs this as a "recently viewed" entry (see utils/recentViews.js) —
    // the other place a task's edit modal opens, besides the dashboard
    // deep-link auto-open above.
    recordView({ type: 'task', id: task.id, title: task.title, subtitle: projectName, projectId });
  }

  if (!board) {
    return (
      <section
        className="prototype-kanban"
        aria-label={`${projectName} Kanban`}
        aria-busy={!loadError}
      >
        <KanbanHeading projectName={projectName} showBreadcrumb={showBreadcrumb} />
        {loadError ? (
          <div>
            <p role="alert" className="my-3 text-sm">
              {loadError}
            </p>
            <button
              type="button"
              className="min-h-11 rounded-md border border-[var(--border-strong)] px-4 py-2"
              onClick={() => {
                setLoadError('');
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <p role="status" className="my-3 text-sm">
            Loading board...
          </p>
        )}
      </section>
    );
  }

  const visibleTasks = filterTasks(board.tasks, filters, now, members);
  const hasFilters = hasTaskFilters(filters);
  const canSwitchProjects = projects.length > 0 && Boolean(onSelectProject);

  return (
    <section
      className="prototype-kanban"
      aria-label={`${projectName} Kanban`}
    >
      <a
        href="#kanban-main"
        onClick={(event) => {
          event.preventDefault();
          panelRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>

      <KanbanHeading
        projectName={projectName}
        showBreadcrumb={showBreadcrumb}
        currentUserRole={currentUserRole}
        mobileProjectSwitcher={canSwitchProjects ? <div className="ml-auto sm:hidden"><ProjectSwitcher compact projectId={projectId} projects={projects} onSelectProject={onSelectProject} /></div> : null}
      />

      <KanbanViewControls
        id={viewId}
        view={view}
        onSelectView={selectView}
        onAddTask={() => createTask()}
        busy={saving || !canCreateTasks}
      >
        {(view === 'board' || canSwitchProjects) && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            {view === 'board' && <div className="hidden sm:block"><KanbanColourKey buttonClass={headerButtonClass} /></div>}
            {canSwitchProjects && (
              <div className="hidden sm:block"><ProjectSwitcher projectId={projectId} projects={projects} onSelectProject={onSelectProject} /></div>
            )}
          </div>
        )}
      </KanbanViewControls>

      {/* SPRINT 3 - Read-only banner for Observers. */}
      {!canCreateTasks &&
        !canEditAllTasks &&
        !canEditOwnTasks &&
        !canAssignTasks &&
        !canDeleteTasks &&
        !canDeleteOwnTasks &&
        !canEditDeliverables && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[var(--border-strong)] px-4 py-3 text-sm text-[var(--text)]"
          >
            <p className="font-semibold">Read-only access</p>
            <p className="mt-1">
              You can view this project and its tasks, but you do not have permission to make changes.
            </p>
          </div>
        )}

      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard
          anchors={board.anchors}
          onSave={saveDeliverable}
          busy={saving}
          canEdit={canEditDeliverables}
        />
      )}

      <TaskFilters filters={filters} members={members} onChange={setFilters} />

      <div role="status" aria-live="polite" className="sr-only">
        {saving ? 'Saving...' : ''}
      </div>

      {feedback && !visibleTasks.some((task) => task.id === feedback.taskId) && (
        <div className="mb-3 flex items-center gap-2 text-xs text-[var(--text)]">
          <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>
          <button
            type="button"
            aria-label="Dismiss task message"
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:text-[var(--accent)]"
            onClick={() => {
              setFeedback(null);
              panelRef.current?.focus();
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

      <div id="kanban-main" ref={panelRef} tabIndex={-1}>
        <div
          id={`${viewId}-panel-board`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-board`}
          hidden={view !== 'board'}
          className="min-w-0"
        >
          <div className="overflow-x-auto">
            <KanbanBoard
              projectId={projectId}
              tasks={visibleTasks}
              members={members}
              now={now}
              onEdit={edit}
              onMove={moveTask}
              onAssign={assignTask}
              busy={saving}
              feedback={feedback}
              onDismissFeedback={() => setFeedback(null)}
              onCreate={createTask}
              hasFilters={hasFilters}
              showWipLimits={prefs.showWipLimits}
              showDeadlineBadges={prefs.showDeadlineBadges}
              canCreateTasks={canCreateTasks}
              canEditTask={canEditTask}
              canMoveTask={canMoveTask}
              canAssignTasks={canAssignTasks}
              canDeleteTasks={canDeleteTask}
            />
          </div>
        </div>
        <div
          id={`${viewId}-panel-calendar`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-calendar`}
          hidden={view !== 'calendar'}
        >
          <ProjectCalendar
            tasks={visibleTasks}
            members={members}
            now={now}
            onEdit={edit}
            onAddTask={canCreateTasks ? (dueDate) => createTask('todo', dueDate) : undefined}
            busy={saving}
          />
        </div>
        <div
          id={`${viewId}-panel-milestones`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-milestones`}
          hidden={view !== 'milestones'}
        >
          {view === 'milestones' && (
            <ProjectMilestones projectId={projectId} tasks={board.tasks} canEdit={canCreateTasks} />
          )}
        </div>
      </div>

      {editing && (
        <TaskModal
          task={editing.task}
          initialStatus={editing.status}
          initialDueDate={editing.dueDate}
          stages={STAGES}
          team={members}
          onSave={saveTask}
          onDelete={deleteTask}
          onArchive={archiveTask}
          onClose={() => {
            if (!lock.current) {
              setEditing(null);
            }
          }}
          canEditContent={canEditModalContent}
          canAssign={canAssignTasks}
          canDelete={canDeleteTask(editing.task)}
          canSave={
            canEditModalContent ||
            Boolean(editing.task && canAssignTasks)
          }
        />
      )}
    </section>
  );
}
