/**
 * client/src/pages/KanbanPage.jsx
 * Full-featured Kanban board page for a single project: loads tasks/deliverables,
 * renders columns, handles create/move/edit/delete with optimistic UI, and exposes
 * keyboard shortcuts and filter controls.
 *
 * Hash route: `#kanban` (project-scoped via ProjectBoard.jsx or demo via KanbanDemo.jsx).
 * Consumes: KanbanBoard, TaskModal, TaskFilters, DeliverablesBoard components.
 * APIs: GET/POST/PATCH/DELETE /api/projects/:projectId/tasks, GET/PUT /api/projects/:projectId/deliverables
 *       via api/tasks.js (loadBoard, createTask, updateTask, deleteTask, saveDeliverable).
 * State: board (tasks+anchors), filters, editing task, feedback toasts, saving lock, live clock.
 *
 * Authorship (from git history across all team branches):
 * Created by Fontaine Wong (git author "Your Name") on 2026-11-16 (origin branch S1-Backup-Kanban-Fontaine, commit "feat: add prototype Kanban as a starting point for further development")
 * Contributors:
 *   - Fontaine Wong (git author "Your Name"): 6 commits
 *   - c24059454: 1 commit
 */
import '../components/kanban/kanban.css';
import { useEffect, useId, useRef, useState } from 'react';
import KanbanBoard from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import { TaskType } from '../components/kanban/TaskCard.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { EMPTY_FILTERS, STAGES, localDate } from '../utils/kanban.js';
import { dateParts, deadlineState, getDeadline } from '../utils/deadline.js';
import * as api from '../api/tasks.js';
import { filterTasks } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';
import useDialog from '../utils/useKanbanDialog.js';

const VIEWS = [
  { id: 'board', label: 'Kanban Board' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'milestones', label: 'Milestones' },
];
const headerButtonClass = 'inline-flex h-8 rounded-md border border-[var(--border-strong)] text-[13px] font-semibold sm:h-9';
const filledButtonClass = 'bg-[var(--text-h)] text-[var(--bg)]';
const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const DATE_LABEL = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const deadlineTextClass = {
  done: 'text-[var(--kanban-due-safe)]',
  overdue: 'text-[var(--kanban-due-overdue)]',
  today: 'text-[var(--kanban-due-warning)]',
  soon: 'text-[var(--kanban-due-warning)]',
};

function MilestoneDialog({ milestone, onSave, onDelete, onClose }) {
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
  });
  const formClass = 'w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-h)]';
  const actionClass = `${headerButtonClass} items-center px-3 disabled:opacity-50`;
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  async function submit(event) {
    event.preventDefault();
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
            {confirming ? 'Delete milestone' : milestone ? 'Edit milestone' : 'Add milestone'}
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
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  className={formClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Target date (optional)</span>
                <input
                  type="date"
                  value={draft.targetDate}
                  onChange={(event) => setDraft({ ...draft, targetDate: event.target.value })}
                  className={formClass}
                />
              </label>
            </>
          )}
          {error && <p role="alert" className="text-sm">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {milestone && !confirming && (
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
            <button ref={cancelRef} type="button" onClick={cancel} className={actionClass}>Cancel</button>
            <button type="submit" className={`${actionClass} ${filledButtonClass}`}>
              {busy ? (confirming ? 'Deleting…' : 'Saving…') : confirming ? 'Delete milestone' : 'Save milestone'}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

function ProjectMilestones({ projectId }) {
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');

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

  const buttonClass = `${headerButtonClass} items-center px-3`;

  return (
    <section aria-label="Project milestones">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">Milestones</h3>
        <button
          type="button"
          onClick={() => {
            setNotice('');
            setEditing({ milestone: null });
          }}
          disabled={result.status !== 'success'}
          className={`${buttonClass} ${filledButtonClass} disabled:opacity-50`}
        >
          Add Milestone
        </button>
      </div>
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
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
            {result.items.map((milestone) => {
              const target = dateParts(milestone.targetDate);
              return (
                <li key={milestone._id} className="flex items-start justify-between gap-4 p-4">
                  <div className="min-w-0 break-words">
                    <h4 className="text-sm font-semibold">{milestone.title}</h4>
                    {milestone.description && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]">{milestone.description}</p>}
                    <p className="mt-2 text-xs text-[var(--text)]">
                      {milestone.status === 'complete' ? 'Complete' : 'Incomplete'}
                      {target && <> · Target <time dateTime={milestone.targetDate}>{DATE_LABEL.format(target.date)}</time></>}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Edit ${milestone.title}`}
                    className={`${buttonClass} shrink-0`}
                    onClick={() => {
                      setNotice('');
                      setEditing({ milestone });
                    }}
                  >
                    Edit
                  </button>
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
          onSave={saveMilestone}
          onDelete={deleteMilestone}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function CalendarTaskCard({ task, assignee, now, onEdit, busy }) {
  const dueColor = deadlineTextClass[deadlineState(task, now)] ?? 'text-[var(--text)]';
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onEdit(task)}
      className="flex w-full flex-col items-start gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 py-1.5 text-left [overflow-wrap:anywhere] enabled:hover:bg-[var(--accent-bg)] disabled:opacity-50"
    >
      <TaskType type={task.type} />
      <span className="w-full text-xs font-semibold text-[var(--text-h)]">{task.title}</span>
      <span className="w-full text-xs text-[var(--text)]">
        <span className="sr-only">Assignee: </span>
        {assignee || 'Unassigned'}
      </span>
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

function ProjectCalendar({ tasks, members, now, onEdit, onAddTask, busy }) {
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [showUndated, setShowUndated] = useState(false);
  const headingId = useId();
  const monthLabel = MONTH_LABEL.format(month);
  const monthKey = localDate(month).slice(0, 7);
  const today = localDate(now);
  const tasksByDate = new Map();
  const memberNames = new Map(members.map(({ id, name }) => [id, name]));
  const undatedTasks = [];

  for (const task of tasks) {
    if (!dateParts(task.dueDate)) {
      if (task.status !== 'done') undatedTasks.push(task);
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
  function moveMonth(offset) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  const controlClass = `${headerButtonClass} ${filledButtonClass} items-center justify-center hover:opacity-90`;
  const arrowClass = `${controlClass} w-8 sm:w-9`;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id={headingId} className="text-base font-semibold" aria-live="polite">{monthLabel}</h3>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setShowUndated(true)}
            className="mt-1 text-left text-xs text-[var(--text)] underline underline-offset-2 hover:text-[var(--text-h)]"
          >
            {undatedTasks.length} matching {undatedTasks.length === 1 ? 'incomplete task has' : 'incomplete tasks have'} no due date.
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
      </div>
      <div role="region" aria-label="Monthly calendar" tabIndex={0} className="overflow-x-auto rounded-lg border border-[var(--border)]">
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
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Add task due ${DATE_LABEL.format(date)}`}
                        onClick={() => onAddTask(dateKey)}
                        className="absolute inset-0 w-full enabled:hover:bg-[var(--accent-bg)]"
                      />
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
                                now={now}
                                onEdit={onEdit}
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

function readView() {
  const [route, query] = window.location.hash.slice(1).split('?');
  const view = new URLSearchParams(query).get('view');
  return route.toLowerCase() === 'kanban' && VIEWS.some(({ id }) => id === view)
    ? view
    : 'board';
}

function KanbanViewControls({ id, view, onSelectView, onAddTask, busy, children }) {
  const tabs = useRef([]);
  const buttonClass = `${headerButtonClass} items-center justify-center px-3.5`;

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
        Add Task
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
            className={`${buttonClass} ${view === key ? filledButtonClass : 'bg-[var(--bg)] text-[var(--text-h)] hover:bg-[var(--code-bg)]'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export function KanbanHeading({ projectName, showBreadcrumb }) {
  return (
    <header className="mb-6 space-y-3">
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
            {projectName && (
              <>
                <li>{projectName}</li>
                <li aria-hidden="true">/</li>
              </>
            )}
            <li>
              <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                Kanban Board
              </span>
            </li>
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="!m-0 flex flex-wrap items-baseline gap-x-2 !text-2xl/8 !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]/9">
            <span>Kanban Board</span>
            {projectName && (
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="mr-2 text-[var(--text)]">·</span>
                {projectName}
              </span>
            )}
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">
            Organise project tasks, track deadlines, and see work move through each stage.
          </p>
        </div>
      </div>
    </header>
  );
}

function ProjectSwitcher({ projectId, projects, onSelectProject }) {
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
      className="relative ml-auto"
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
        className={`${headerButtonClass} ${filledButtonClass} items-stretch overflow-hidden shadow-2xs transition-opacity hover:opacity-90`}
      >
        <span className="flex items-center px-3.5">Switch Projects</span>
        <span className="flex w-9 shrink-0 items-center justify-center border-l border-[var(--border-strong)]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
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
export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
  showBreadcrumb = false,
}) {
  if (!projectId) return <p>Select a project to view its Kanban board.</p>;
  return (
    <ProjectKanban
      key={projectId}
      {...{ projectId, projectName, members, projects, onSelectProject, showBreadcrumb }}
    />
  );
}
function ProjectKanban({ projectId, projectName, members, projects, onSelectProject, showBreadcrumb }) {
  // User preferences (WIP limits, deadline badges, deliverables banner, delete confirmation).
  const [prefs] = usePreferences();
  // Board data: { tasks: KanbanTask[], anchors: KanbanDeliverable[] } — null while loading.
  const [board, setBoard] = useState(null);
  // Load error message for retry UI.
  const [loadError, setLoadError] = useState('');
  // Incremented to force a reload (e.g. after retry click).
  const [attempt, setAttempt] = useState(0);
  // Global saving lock — prevents concurrent mutations.
  const [saving, setSaving] = useState(false);
  // Mutex ref: true while a mutate() call is in flight.
  const lock = useRef(false);
  // Tracks component mount state to ignore stale responses after unmount.
  const active = useRef(false);
  // Filter state (search, assignee, type, overdue) — synced with TaskFilters.
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  // Board vs calendar view (persisted per browser via localStorage `readView`).
  const [view, setView] = useState(readView);
  const viewId = useId();
  const panelRef = useRef(null);
  // Currently editing task: { task: KanbanTask|null, status: string } — null closes modal.
  const [editing, setEditing] = useState(null);
  // Toast feedback for last mutation: { taskId, message, error? }.
  const [feedback, setFeedback] = useState(null);
  // Live clock refreshed every 30s and on window focus — drives deadline badges.
  const [now, setNow] = useState(() => new Date());
  // Board loading effect: fetches tasks + deliverables for the project.
  // Runs on mount, projectId change, or attempt increment (retry).
  // Uses AbortController to cancel in-flight request on unmount or re-run.
  // On success: sets board, clears error, and checks sessionStorage for a pending
  // new-task flag (set by TasksItems.jsx after creating a task) to auto-open the create modal.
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
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task: null, status, dueDate });
  }

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBoard(data);
          try {
            if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
              sessionStorage.removeItem('kanban_pending_new_task');
              setEditing({ task: null, status: 'todo' });
            }
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [projectId, attempt]);

  // Global keyboard shortcut listener: Ctrl/Cmd+Shift+N opens new-task modal in 'todo'.
  // Event is dispatched by Header.jsx (⌘K search) and TasksItems.jsx.
  // Guarded by board existence and lock to avoid opening during save.
  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || view === 'milestones' || lock.current) return;
      setFeedback(null);
      setEditing({ task: null, status: 'todo' });
    };
    window.addEventListener('kanban:new-task', onNewTaskShortcut);
    return () => window.removeEventListener('kanban:new-task', onNewTaskShortcut);
  }, [board, view]);
  // Centralized mutation wrapper: enforces single-flight lock, sets saving flag,
  // clears feedback, runs the async operation, and on success calls confirm(result)
  // only if component is still mounted (active.current).
  // Returns the operation's promise so callers can await it (e.g. moveTask).
  async function mutate(operation, confirm) {
    if (lock.current) throw new Error('Please wait for the current save to finish.');
    lock.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await operation();
      if (active.current) confirm(result);
      return result;
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  }
  // Live clock effect: updates `now` every 30 seconds and on window focus.
// Drives deadline badge colors (overdue, due soon) in KanbanBoard.
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  // Creates or updates a task via mutate().
// previous = editing.task (null for create, task object for edit).
// On success: optimistically updates board.tasks array, sets feedback toast,
// closes modal, and dispatches 'taskschange' event for TasksDone/Calendar sync.
  function saveTask(fields) {
    const previous = editing.task;
    return mutate(
      () =>
        previous
          ? api.updateTask(projectId, previous.id, fields)
          : api.createTask(projectId, fields),
      (task) => {
        setBoard((current) => ({
          ...current,
          tasks: previous
            ? current.tasks.map((item) => (item.id === task.id ? task : item))
            : [...current.tasks, task],
        }));
        setFeedback({ taskId: task.id, message: previous ? 'Task saved.' : 'Task created.' });
        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }
  // Moves a task to a new stage (column) via PATCH /tasks/:id.
// Optimistic: shows "Saving status..." feedback immediately, then on success
// updates board.tasks with the returned task and shows confirmation toast.
// On failure: shows error toast with the previous stage label and instructs user to retry.
// Guards: lock, task exists, status actually changes, status is a valid STAGES value.
  async function moveTask(id, status) {
    const previous = board.tasks.find((task) => task.id === id);
    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    )
      return;
    try {
      const request = mutate(
        () => api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));
          setFeedback({
            taskId: id,
            message: `Moved to ${STAGES.find((stage) => stage.id === task.status)?.label || task.status}.`,
          });
          window.dispatchEvent(new Event('taskschange'));
        },
      );
      setFeedback({ taskId: id, message: 'Saving status...' });
      await request;
    } catch (error) {
      if (active.current)
        setFeedback({
          taskId: id,
          error: true,
          message: `${error.message} Task remains in ${STAGES.find((stage) => stage.id === previous.status).label}. Drag again to retry.`,
        });
    }
  }
  // Deletes a task via DELETE /tasks/:id.
// If prefs.confirmBeforeDelete is true, shows native confirm dialog first.
// On success: filters task out of board.tasks, clears editing if it was that task,
// shows feedback toast, dispatches 'taskschange'.
  function deleteTask(id) {
    if (
      prefs.confirmBeforeDelete &&
      !window.confirm('Are you sure you want to permanently delete this task?')
    ) {
      return Promise.resolve();
    }
    return mutate(
      () => api.deleteTask(projectId, id),
      () => removeTaskFromBoard(id, 'Task deleted.'),
    );
  }
  function archiveTask(id) {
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
  // Updates a deliverable group (presentation/demo/report/documentation) via PUT /deliverables/:type.
  // On success: replaces the matching anchor in board.anchors with the saved group.
  function saveDeliverable(group) {
    return mutate(
      () => api.saveDeliverable(projectId, group.type, group.links),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) => (anchor.type === saved.type ? saved : anchor)),
        }));
      },
    );
  }
// Opens the TaskModal for editing an existing task.
// Guarded by lock to avoid opening during a save.
  function edit(task) {
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task });
  }
  // Loading / error state: shows a retry button on failure or a spinner while loading.
  // aria-busy signals loading to AT; role="alert" on error, role="status" while loading.
  if (!board)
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
  // Compute visible tasks after applying filters (search, assignee, type, overdue).
  const visibleTasks = filterTasks(board.tasks, filters, now);
  // True if any filter is non-default — used by KanbanBoard to show "X tasks hidden" badge.
  const hasFilters = !!(
    filters.search ||
    filters.assignee !== '*' ||
    filters.type !== 'all' ||
    filters.overdue
  );
  return (
    <section className="prototype-kanban" aria-label={`${projectName} Kanban`}>
      {/* ---- Section: Skip Link ---- */}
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
      {/* ---- Section: Header (page heading + board/calendar view tabs + project switcher) ---- */}
      <KanbanHeading projectName={projectName} showBreadcrumb={showBreadcrumb} />
      <KanbanViewControls
        id={viewId}
        view={view}
        onSelectView={selectView}
        onAddTask={() => createTask()}
        busy={saving}
      >
        {projects.length > 0 && onSelectProject && (
          <ProjectSwitcher projectId={projectId} projects={projects} onSelectProject={onSelectProject} />
        )}
      </KanbanViewControls>
      {/* ---- Section: Deliverables Banner ---- */}
      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard anchors={board.anchors} onSave={saveDeliverable} busy={saving} />
      )}
      {/* ---- Section: Task Filters ---- */}
      <TaskFilters filters={filters} members={members} onChange={setFilters} />
      {/* ---- Section: Live Region for Saving Status ---- */}
      <div role="status" aria-live="polite" className="sr-only">
        {saving ? 'Saving...' : ''}
      </div>
      {/* ---- Section: Feedback Toast (when filtered out) ---- */}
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
      {/* ---- Section: Kanban Board ---- */}
      <div
        id="kanban-main"
        ref={panelRef}
        tabIndex={-1}
      >
        <div
          id={`${viewId}-panel-board`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-board`}
          hidden={view !== 'board'}
          className="min-w-0 overflow-x-auto"
        >
          <KanbanBoard
            tasks={visibleTasks}
            members={members}
            now={now}
            onEdit={edit}
            onMove={moveTask}
            busy={saving}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(null)}
            onCreate={createTask}
            hasFilters={hasFilters}
            showWipLimits={prefs.showWipLimits}
            showDeadlineBadges={prefs.showDeadlineBadges}
          />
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
            onAddTask={(dueDate) => createTask('todo', dueDate)}
            busy={saving}
          />
        </div>
        <div
          id={`${viewId}-panel-milestones`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-milestones`}
          hidden={view !== 'milestones'}
        >
          {view === 'milestones' && <ProjectMilestones projectId={projectId} />}
        </div>
      </div>
      {/* ---- Section: Task Modal ---- */}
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
            if (!lock.current) setEditing(null);
          }}
        />
      )}
    </section>
  );
}
