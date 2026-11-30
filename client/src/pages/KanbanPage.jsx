import '../components/kanban/kanban.css';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import KanbanBoard, { KanbanColourKey } from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import { TaskDeadlineBadge, TaskPriority, TaskTypeBadge } from '../components/kanban/TaskCard.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { canonicalAssigneeEmail, EMPTY_FILTERS, findMemberByAssignee, memberEmail, STAGES, localDate } from '../utils/kanban.js';
import { dateParts, deadlineState } from '../utils/deadline.js';
import * as api from '../api/tasks.js';
import { getSession } from '../api/auth.js';
import { filterTasks, hasTaskFilters } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';
import { recordProjectVisit } from '../utils/recentProjects.js';
import { recordView } from '../utils/recentViews.js';
import useDialog from '../utils/useKanbanDialog.js';
import { notify } from '../utils/toasts.js';
import {
  KANBAN_NEW_TASK_EVENT,
  KANBAN_TOGGLE_COLUMNS_EVENT,
  canFireSingleKeyShortcut,
  maybeShowShortcutsHint,
  openShortcutsModal,
} from '../utils/shortcuts.js';

const VIEWS = [
  { id: 'board', label: 'Kanban Board', shortcut: 'B' },
  { id: 'calendar', label: 'Calendar', shortcut: 'C' },
  { id: 'milestones', label: 'Milestones', shortcut: 'M' },
];
const headerButtonClass = 'kanban-button kanban-button-bordered font-semibold';
const filledButtonClass = 'kanban-primary kanban-filled-button';
const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const DATE_LABEL = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const calendarDeadlineLabel = {
  done: 'Completed',
  overdue: 'Overdue',
  today: 'Due today',
  soon: 'Due soon',
  none: 'No due date',
};

function MilestoneDialog({ milestone, tasks, reviewers, onSave, onDelete, onClose, canEdit = false }) {
  const dialogRef = useDialog();
  const id = useId();
  const pending = useRef(false);
  const cancelRef = useRef(null);
  const reviewerSelectRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [titleError, setTitleError] = useState('');
  const [draft, setDraft] = useState({
    title: milestone?.title ?? '',
    description: milestone?.description ?? '',
    targetDate: milestone?.targetDate ?? '',
    taskIds: milestone?.taskIds ?? [],
    definitionOfDone: milestone?.definitionOfDone ?? '',
    requiresReview: milestone?.requiresReview ?? true,
    reviewerId: milestone?.effectiveReviewer?.id ?? null,
  });
  const taskOptions = new Map((milestone?.linkedTasks ?? []).map((task) => [task._id, task]));
  for (const task of tasks) taskOptions.set(task.id, task);
  const formClass = 'w-full rounded-md border bg-[var(--bg)] px-3 text-sm text-[var(--text-h)]';
  const fieldClass = `${formClass} kanban-field`;
  const textareaClass = `${formClass} kanban-large-field py-2`;
  const actionClass = `${headerButtonClass} items-center px-2.5 disabled:opacity-50`;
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
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${id}-heading`}>
              {confirming ? 'Delete milestone' : milestone ? (canEdit ? 'Edit milestone' : 'View milestone') : 'Add milestone'}
            </h2>
            {!confirming && (
              <button
                type="button"
                onClick={cancel}
                aria-label="Close milestone dialog"
                className="kanban-button kanban-button-square text-2xl leading-none text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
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
                  className={fieldClass}
                />
              </label>
              {titleError && <p id={`${id}-title-error`} role="alert" className="text-sm">{titleError}</p>}
              <label className="block space-y-1 text-sm">
                <span>Description (optional)</span>
                <textarea
                  rows={4}
                  maxLength={10000}
                  value={draft.description}
                  placeholder="Describe the goal of this milestone"
                  readOnly={!canEdit}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  className={`${textareaClass} kanban-placeholder`}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Target date (optional)</span>
                <input
                  type="date"
                  value={draft.targetDate}
                  disabled={!canEdit}
                  onChange={(event) => setDraft({ ...draft, targetDate: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <div className="space-y-1">
                <label className="block space-y-1 text-sm">
                  <span>Definition of Done (optional)</span>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={draft.definitionOfDone}
                    readOnly={!canEdit}
                    onChange={(event) => setDraft({ ...draft, definitionOfDone: event.target.value })}
                    className={textareaClass}
                  />
                </label>
                <label className="flex min-h-8 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.requiresReview}
                    disabled={!canEdit}
                    onChange={(event) => setDraft({ ...draft, requiresReview: event.target.checked })}
                  />
                  Requires review
                </label>
                <div className="space-y-1 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={`${id}-reviewer`}>Reviewer (optional)</label>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={!draft.reviewerId}
                        className="min-h-6 rounded-sm px-1 text-xs text-[var(--text)] enabled:hover:text-[var(--text-h)] disabled:opacity-50"
                        onClick={() => {
                          setDraft({ ...draft, reviewerId: null });
                          reviewerSelectRef.current?.focus();
                        }}
                      >
                        Clear Reviewer
                      </button>
                    )}
                  </div>
                  <select
                    id={`${id}-reviewer`}
                    ref={reviewerSelectRef}
                    value={draft.reviewerId ?? ''}
                    disabled={!canEdit}
                    onChange={(event) => setDraft({ ...draft, reviewerId: event.target.value || null })}
                    className={fieldClass}
                  >
                    <option value="" disabled>Select a reviewer</option>
                    {reviewers.map(({ id, name }) => <option key={id} value={id}>{name || id}</option>)}
                  </select>
                </div>
              </div>
              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm font-semibold">Related tasks</legend>
                {canEdit && milestone?.missingTaskCount > 0 && (
                  <p className="mb-2 text-sm">Some linked tasks were deleted. Saving removes those links.</p>
                )}
                {taskOptions.size === 0 ? (
                  <p className="text-sm text-[var(--text)]">No tasks available in this project.</p>
                ) : (
                  <ul className="kanban-large-field overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] px-2">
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
                className={`${actionClass} mr-auto text-[var(--text-h)]`}
              >
                Delete
              </button>
            )}
            <button ref={cancelRef} type="button" onClick={cancel} className={actionClass}>
              {canEdit ? 'Cancel' : 'Close'}
            </button>
            {canEdit && (
              <button type="submit" className={`${actionClass} ${filledButtonClass}`}>
                {busy ? (confirming ? 'Deleting…' : 'Saving…') : confirming ? 'Delete milestone' : 'Save'}
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

function MilestoneReviewDialog({ milestone, reopen, onSubmit, onClose }) {
  const dialogRef = useDialog();
  const headingId = useId();
  const lock = useRef(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const action = reopen ? 'Confirm reopen' : 'Confirm achieved';
  const actionClass = `${headerButtonClass} justify-center px-3 disabled:opacity-50`;

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await onSubmit(milestone._id, reopen
        ? { status: 'incomplete' }
        : { status: 'complete', reviewerNotes: notes });
      onClose();
    } catch (failure) {
      setError(failure.message);
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!lock.current) onClose();
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <h2 id={headingId}>{reopen ? 'Reopen milestone' : action}</h2>
          <p className="break-words text-sm">{milestone.title}</p>
          {reopen ? (
            <p className="text-sm">Reopening this milestone clears its achievement record and reviewer notes.</p>
          ) : (
            <label className="block space-y-1 text-sm">
              <span>Reviewer notes (optional)</span>
              <textarea
                autoFocus
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="w-full rounded-md border bg-[var(--bg)] px-3 py-2"
              />
            </label>
          )}
          {error && <p role="alert" className="text-sm">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button autoFocus={reopen} type="button" onClick={onClose} className={actionClass}>Cancel</button>
            <button type="submit" className={`${actionClass} ${filledButtonClass}`}>
              {busy ? 'Saving…' : action}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

const milestoneProgressClass = 'block h-2 appearance-none overflow-hidden rounded-full bg-[var(--milestone-track,var(--border))] [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-[var(--milestone-track,var(--border))] [&::-webkit-progress-value]:bg-current';

const milestoneBadgeTones = {
  neutral: 'var(--text-h)',
  success: 'var(--kanban-due-safe)',
  warning: 'var(--kanban-due-warning)',
  danger: 'var(--kanban-bug)',
};

function MilestoneBadge({ children, tone = 'neutral' }) {
  const lowPriority = tone === 'low';
  return (
    <span
      style={lowPriority ? undefined : { '--kanban-deadline-accent': milestoneBadgeTones[tone] }}
      className={lowPriority ? 'kanban-badge kanban-priority-badge kanban-priority-low' : 'kanban-badge kanban-deadline-label'}
    >
      {children}
    </span>
  );
}

function milestoneShortDate(date, now, { includeYear = false } = {}) {
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: includeYear || date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function milestoneDayDifference(date, reference) {
  // Compare local calendar dates as UTC days so daylight saving does not change the count.
  return (Date.parse(localDate(date)) - Date.parse(localDate(reference))) / 86_400_000;
}

function milestoneDayCount(days) {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function milestoneDaysRemaining(target, now) {
  const days = milestoneDayDifference(target.date, now);
  return days === 0 ? 'Today' : `${milestoneDayCount(Math.abs(days))} ${days < 0 ? 'overdue' : 'left'}`;
}

function MilestoneConclusion({ achieved, achievedOn, completedAt, target, targetDate, now }) {
  if (achieved) {
    const daysLate = achievedOn && target ? milestoneDayDifference(achievedOn, target.date) : 0;
    return (
      <p title={target && `Target date: ${DATE_LABEL.format(target.date)}`}>
        Achieved{achievedOn && <> <time dateTime={completedAt}>{milestoneShortDate(achievedOn, now, { includeYear: true })}</time></>}
        {daysLate > 0 && (
          <span className="text-[var(--kanban-due-warning)]"> · {milestoneDayCount(daysLate)} late</span>
        )}
      </p>
    );
  }
  if (!target) return <p>No target date</p>;

  const daysLeft = milestoneDayDifference(target.date, now);
  return (
    <p title={DATE_LABEL.format(target.date)}>
      {daysLeft < 0 ? (
        <span className="text-[var(--kanban-due-overdue)]">{milestoneDayCount(-daysLeft)} overdue</span>
      ) : daysLeft === 0 ? (
        <>Due <time dateTime={targetDate}>today</time></>
      ) : (
        <>Due <time dateTime={targetDate}>{milestoneShortDate(target.date, now)}</time> · {milestoneDayCount(daysLeft)} left</>
      )}
    </p>
  );
}

function ProjectMilestones({ projectId, tasks, members, canEdit = false }) {
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);
  const [expandedTasks, setExpandedTasks] = useState(() => new Set());
  const taskListId = useId();
  const afterReviewFocus = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    api.loadMilestones(projectId, controller.signal).then(
      ({ items, reviewers }) => {
        if (!controller.signal.aborted) setResult({ status: 'success', items, reviewers });
      },
      (failure) => {
        if (!controller.signal.aborted) {
          setResult((current) => ({ ...current, status: 'error', message: failure.message }));
        }
      },
    );
    return () => controller.abort();
  }, [projectId, attempt, tasks]);

  useEffect(() => {
    if (!review && afterReviewFocus.current) {
      afterReviewFocus.current.focus();
      afterReviewFocus.current = null;
    }
  }, [review]);

  async function saveMilestone(id, fields) {
    const saved = await api.saveMilestone(projectId, id, fields);
    setResult((current) => ({
      ...current,
      items: id ? current.items.map((item) => item._id === id ? saved : item) : [...current.items, saved],
    }));
    setAttempt((value) => value + 1);
    const milestoneNotice = fields.status === 'complete' ? 'Milestone achieved.' :
      fields.status === 'incomplete' ? 'Milestone reopened.' : id ? 'Milestone updated.' : 'Milestone created.';
    setNotice(milestoneNotice);
    notify(milestoneNotice);
  }

  async function deleteMilestone(id) {
    await api.deleteMilestone(projectId, id);
    setResult((current) => ({ ...current, items: current.items.filter((item) => item._id !== id) }));
    setAttempt((value) => value + 1);
    setNotice('Milestone deleted.');
    notify('Milestone deleted.');
  }

  const buttonClass = `${headerButtonClass} items-center px-2.5`;
  const items = [...(result.items ?? [])].sort((first, second) =>
    (first.targetDate || '9999-99-99').localeCompare(second.targetDate || '9999-99-99') ||
    (first.createdAt ?? '').localeCompare(second.createdAt ?? ''),
  );
  const projectTasks = new Map(items.flatMap(({ linkedTasks }) => linkedTasks.map((task) => [task._id, task])));
  const achievedCount = items.filter(({ status }) => status === 'complete').length;
  const completedTaskCount = [...projectTasks.values()].filter(({ status }) => status === 'done').length;
  const now = new Date();

  return (
    <section aria-label="Project milestones">
      <div className={`${items.length > 0 ? 'mb-1.5' : 'mb-4'} flex items-center justify-between gap-3`}>
        <div>
          <h2 className="!m-0 !text-base !font-semibold !tracking-normal">Milestones</h2>
          {result.status === 'success' && (
            <p className="text-sm tabular-nums text-[var(--text)]">
              {achievedCount} of {items.length} milestones achieved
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
            className={`${headerButtonClass} ${filledButtonClass} kanban-button-square disabled:opacity-50 sm:w-auto sm:px-2.5`}
          >
            <svg aria-hidden="true" className="size-4 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            <span className="hidden sm:inline">Add Milestone</span>
          </button>
        )}
      </div>
      {result.status === 'success' && items.length > 0 && (
        <div className="mb-4 space-y-1.5">
          <progress
            aria-label="Project milestone progress"
            max={items.length}
            value={achievedCount}
            className={`w-full text-[var(--kanban-green)] ${milestoneProgressClass}`}
          />
          <p className="text-xs tabular-nums text-[var(--text)]">
            {completedTaskCount} of {projectTasks.size} linked tasks completed
          </p>
        </div>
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
        items.length ? (
          <ul className="space-y-3">
            {items.map((milestone) => {
              const {
                _id, title, targetDate, linkedTasks, achievedTaskIds, definitionOfDone,
                effectiveReviewer, requiresReview, reviewerNotes, completedAt, missingTaskCount,
              } = milestone;
              const target = dateParts(targetDate);
              const done = linkedTasks.filter((task) => task.status === 'done').length;
              const achieved = milestone.status === 'complete';
              const achievedOn = completedAt ? new Date(completedAt) : null;
              const changed = achieved && (done !== linkedTasks.length || Boolean(completedAt &&
                (achievedTaskIds.length !== linkedTasks.length ||
                  linkedTasks.some((task) => !achievedTaskIds.includes(task._id)))));
              const orderedTasks = [...linkedTasks].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
              const canReview = achieved ? milestone.canWithdraw : milestone.canConfirm;
              const missingReviewer = requiresReview && !effectiveReviewer;
              const noTasks = linkedTasks.length === 0;
              const overdue = !achieved && target && milestoneDayDifference(target.date, now) < 0;
              const showTasks = expandedTasks.has(_id);
              const panelId = `${taskListId}-${_id}`;
              let reviewHint;
              if (!canReview) {
                if (missingReviewer) reviewHint = 'Assign a reviewer first.';
                else if (!achieved && missingTaskCount) reviewHint = 'Remove deleted task links first.';
                else if (!achieved && done < linkedTasks.length) reviewHint = 'Finish all linked tasks first.';
                else reviewHint = 'Only the assigned reviewer can perform this action.';
              }

              return (
                <li
                  key={_id}
                  className={`cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-3 [overflow-wrap:anywhere]${canEdit ? ' hover:bg-[var(--accent-bg)]' : ''}`}
                  style={{ '--milestone-track': 'light-dark(color-mix(in srgb, var(--border-strong) 35%, var(--border)), var(--border))' }}
                  onClick={(event) => {
                    if (event.target.closest('button, summary, [data-milestone-task-scroll]')) return;
                    event.currentTarget.querySelector('[data-milestone-details]')?.focus();
                    setEditing({ milestone });
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <h3 className="min-w-0 !m-0 text-sm font-semibold leading-snug text-[var(--text-h)]">{title}</h3>
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                      <MilestoneBadge tone={achieved ? 'success' : done > 0 ? 'low' : 'neutral'}>
                        {achieved ? 'Achieved' : done > 0 ? 'In progress' : 'Not started'}
                      </MilestoneBadge>
                      {overdue && <MilestoneBadge tone="danger">Overdue</MilestoneBadge>}
                      {missingReviewer && <MilestoneBadge tone="danger">Missing reviewer</MilestoneBadge>}
                      {noTasks && <MilestoneBadge tone="danger">No tasks</MilestoneBadge>}
                      {changed && (
                        <MilestoneBadge tone="warning">Task changed after achieved</MilestoneBadge>
                      )}
                      <button
                        type="button"
                        data-milestone-details
                        aria-label={`${canEdit ? 'Edit' : 'View'} milestone ${title}`}
                        title={canEdit ? 'Edit milestone' : 'View milestone'}
                        className="flex size-6 shrink-0 items-center justify-center rounded-sm text-[var(--text)] hover:bg-[var(--code-bg)]"
                        onClick={() => setEditing({ milestone })}
                      >
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          {canEdit ? (
                            <path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" />
                          ) : (
                            <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Zm12.5 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z" />
                          )}
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text)]">
                    <MilestoneConclusion
                      achieved={achieved}
                      achievedOn={achievedOn}
                      completedAt={completedAt}
                      target={target}
                      targetDate={targetDate}
                      now={now}
                    />
                  </div>

                  {definitionOfDone && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-[var(--text-h)]">
                      <span className="mr-1.5 font-medium">Done when</span>
                      {definitionOfDone}
                    </p>
                  )}

                  <div className="mt-1 text-xs text-[var(--text-h)]">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-controls={panelId}
                        aria-expanded={showTasks}
                        className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        onClick={() => setExpandedTasks((current) => {
                          const next = new Set(current);
                          if (next.has(_id)) next.delete(_id);
                          else next.add(_id);
                          return next;
                        })}
                      >
                        {showTasks ? 'Hide tasks' : 'Show tasks'}
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={showTasks ? 'rotate-180' : undefined}>
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </button>
                      <span className="shrink-0 tabular-nums text-[var(--text)]">{done}/{linkedTasks.length} tasks</span>
                      <progress
                        aria-label={`Linked task progress for ${title}`}
                        aria-valuetext={noTasks ? 'No linked tasks' : undefined}
                        max={linkedTasks.length || 1}
                        value={done}
                        className={`min-w-0 flex-1 text-[var(--text)] ${milestoneProgressClass}`}
                      />
                    </div>
                    <div id={panelId} hidden={!showTasks}>
                      {orderedTasks.length ? (
                        <div data-milestone-task-scroll className="cursor-auto overflow-x-auto" tabIndex={0} role="region" aria-label={`Linked tasks for ${title}`}>
                          <table className="w-full whitespace-nowrap text-left">
                            <thead className="sr-only">
                              <tr>
                                <th scope="col">Task</th>
                                <th scope="col">Status</th>
                                <th scope="col">Assignee</th>
                                <th scope="col">Due date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {orderedTasks.map((task) => {
                                const assignee = findMemberByAssignee(members, task.assigneeUserId);
                                const assigneeLabel = assignee?.name || assignee?.email ||
                                  (task.assigneeUserId?.includes('@') ? task.assigneeUserId : null);
                                const due = dateParts(task.dueDate);
                                return (
                                  <tr key={task._id}>
                                    <td className="py-1 pr-3">{task.title}{task.archived && ' (Archived)'}</td>
                                    <td className="py-1 pr-3">{STAGES.find((stage) => stage.id === task.status)?.label ?? task.status}</td>
                                    <td className="py-1 pr-3">{assigneeLabel ?? 'Unassigned'}</td>
                                    <td className="py-1">
                                      {due ? (
                                        <>Due <time dateTime={task.dueDate} title={DATE_LABEL.format(due.date)}>{milestoneShortDate(due.date, now, { includeYear: true })}</time> · {milestoneDaysRemaining(due, now)}</>
                                      ) : 'No due date'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : <p className="pb-2">No linked tasks</p>}
                    </div>
                  </div>

                  <div className="mt-1.5 border-t border-[var(--milestone-track)] pt-1.5 text-xs text-[var(--text)]">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
                        {requiresReview && (
                          missingReviewer ? (
                            <span className="inline-flex min-h-6 items-center gap-1 text-[var(--kanban-bug)]">
                              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="m12 3 10 17H2L12 3Zm0 6v4m0 3h.01" />
                              </svg>
                              Missing reviewer
                            </span>
                          ) : (
                            <span className="inline-flex min-h-6 items-center gap-1">
                              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <circle cx="12" cy="7" r="4" />
                                <path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
                              </svg>
                              Reviewer: {effectiveReviewer.name || effectiveReviewer.id}
                            </span>
                          )
                        )}
                        {noTasks && (
                          <span className="inline-flex min-h-6 items-center gap-1 text-[var(--kanban-bug)]">
                            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                              <path d="m12 3 10 17H2L12 3Zm0 6v4m0 3h.01" />
                            </svg>
                            No linked tasks
                          </span>
                        )}
                        {reviewerNotes && (
                          <details className="group min-w-0 max-w-full sm:max-w-64">
                            <summary className="flex min-h-6 cursor-pointer list-none items-center gap-1 rounded-sm [&::-webkit-details-marker]:hidden">
                              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                                <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM7 8h10M7 12h6" />
                              </svg>
                              <span className="sr-only">Reviewer notes:</span>
                              <span className="min-w-0 truncate group-open:whitespace-pre-wrap group-open:[overflow-wrap:anywhere]">{reviewerNotes}</span>
                              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="ml-auto shrink-0 group-open:rotate-180">
                                <path d="m6 9 6 6 6-6" />
                              </svg>
                            </summary>
                          </details>
                        )}
                      </div>
                      <div className="ml-auto flex flex-wrap items-start justify-end gap-x-3 gap-y-1">
                        {canEdit && (
                          <>
                            {!canReview && reviewHint && (
                              <span id={`${panelId}-review-hint`} className="sr-only">
                                {reviewHint}
                              </span>
                            )}
                            <button
                              type="button"
                              aria-disabled={!canReview}
                              aria-describedby={!canReview && reviewHint ? `${panelId}-review-hint` : undefined}
                              title={reviewHint}
                              className="min-h-6 rounded-sm px-1 hover:text-[var(--text-h)] aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                              onClick={(event) => {
                                if (!canReview) return;
                                setNotice('');
                                setReview({
                                  milestone,
                                  reopen: achieved,
                                  fallback: event.currentTarget.closest('li')?.querySelector('[data-milestone-details]'),
                                });
                              }}
                            >
                              {achieved ? 'Reopen' : 'Confirm achieved'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {missingTaskCount > 0 && (
                      <p className="mt-1">
                        {missingTaskCount === 1 ? 'One linked task was deleted.' : `${missingTaskCount} linked tasks were deleted.`}
                        {canEdit && ' Open Edit and save to remove deleted links.'}
                      </p>
                    )}

                  </div>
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
          reviewers={result.reviewers}
          onSave={saveMilestone}
          onDelete={deleteMilestone}
          onClose={() => setEditing(null)}
          canEdit={canEdit}
        />
      )}
      {review && (
        <MilestoneReviewDialog
          milestone={review.milestone}
          reopen={review.reopen}
          onSubmit={async (id, fields) => {
            await saveMilestone(id, fields);
            afterReviewFocus.current = review.fallback;
          }}
          onClose={() => setReview(null)}
        />
      )}
    </section>
  );
}

function CalendarTaskCard({ task, assignee, projectName, now, onOpen, busy }) {
  const state = deadlineState(task, now);
  const dueLabel = calendarDeadlineLabel[state];
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onOpen(task)}
      className="flex w-full flex-col items-start gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 py-1.5 text-left [overflow-wrap:anywhere] enabled:hover:bg-[var(--accent-bg)] disabled:opacity-50"
    >
      <span className="flex flex-wrap items-center gap-1">
        <TaskTypeBadge type={task.type} />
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
      {dueLabel && <TaskDeadlineBadge state={state} label={dueLabel} />}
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
  const arrowClass = `${controlClass} kanban-button-square`;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full md:w-auto">
          <h2 id={headingId} className="!m-0 !text-base !font-semibold !tracking-normal" aria-live="polite">{monthLabel}</h2>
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
            <button type="button" className={`${controlClass} px-2.5`} onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}>Current month</button>
            <button type="button" className={arrowClass} aria-label="Next month" onClick={() => moveMonth(1)}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
          {onAddTask && (
            <button type="button" disabled={busy} onClick={() => onAddTask()} aria-label="Add task" title="Add task" className={`${controlClass} kanban-button-square disabled:opacity-50 md:hidden`}>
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
                  <h3 className="border-b border-[var(--border)] pb-2 text-sm font-semibold text-[var(--text-h)]">
                    <time dateTime={dateKey}>{DATE_LABEL.format(date)}</time>
                  </h3>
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
      notify('Task updated.');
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
          <button type="button" className={`${headerButtonClass} items-center px-2.5`} onClick={() => {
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

function KanbanViewControls({ id, view, onSelectView, onAddTask, busy, allowShortcuts = false, children }) {
  const tabs = useRef([]);
  const buttonClass = `${headerButtonClass} kanban-button-square sm:w-auto sm:px-2.5`;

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
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy || view === 'milestones'}
        onClick={onAddTask}
        aria-keyshortcuts={allowShortcuts ? 'n' : undefined}
        title={allowShortcuts ? 'Add Task (N)' : undefined}
        className={`${buttonClass} ${filledButtonClass} enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <svg aria-hidden="true" className="size-4 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        <span className="sr-only sm:not-sr-only">Add Task</span>
        {allowShortcuts && (
          <kbd
            aria-hidden="true"
            className="ml-1.5 hidden rounded border border-current/40 px-1 py-0.5 font-mono text-[10px] leading-none lg:inline-block"
          >
            N
          </kbd>
        )}
      </button>
      <span aria-hidden="true" className="h-6 border-l border-[var(--border-strong)]" />
      <div role="tablist" aria-label="Project views" className="flex flex-wrap items-center gap-2">
        {VIEWS.map(({ id: key, label, shortcut }, index) => (
          <button
            key={key}
            ref={(element) => { tabs.current[index] = element; }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-controls={`${id}-panel-${key}`}
            aria-selected={view === key}
            aria-keyshortcuts={allowShortcuts ? shortcut.toLowerCase() : undefined}
            title={allowShortcuts ? `${label} (${shortcut})` : undefined}
            tabIndex={view === key ? 0 : -1}
            onClick={() => onSelectView(key)}
            onKeyDown={(event) => navigateTabs(event, index)}
            className={`${buttonClass} kanban-view-button ${view === key ? filledButtonClass : 'bg-[var(--bg)] hover:bg-[var(--accent-bg)]'}`}
          >
            <ViewIcon view={key} />
            <span className="sr-only sm:not-sr-only">{label}</span>
            {allowShortcuts && (
              <kbd
                aria-hidden="true"
                className="ml-1.5 hidden rounded border border-current/30 px-1 py-0.5 font-mono text-[10px] leading-none opacity-80 lg:inline-block"
              >
                {shortcut}
              </kbd>
            )}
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
    <span className={`kanban-role-badge kanban-role-${badgeType} inline-flex items-center rounded-md border px-1 font-mono text-xs/[14px]`}>
      {label}
    </span>
  );
}

export function KanbanHeading({ projectName, showBreadcrumb, currentUserRole, githubRepo = null, mobileProjectSwitcher }) {
  return (
    <header className="mb-6 space-y-3">
      {(showBreadcrumb || currentUserRole || githubRepo?.fullName) && (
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
          {githubRepo?.fullName && (
            <a
              href={githubRepo.htmlUrl || `https://github.com/${githubRepo.fullName}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-6 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              GitHub · {githubRepo.fullName}
            </a>
          )}
          {currentUserRole && (
            <div className="ml-auto flex items-center gap-2 text-xs text-[var(--text)]">
              Your project role:
              <ProjectRoleBadge role={currentUserRole} />
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="!m-0 [overflow-wrap:anywhere] !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]">{projectName || 'Project'}</h1>
          <p className="mt-1 text-xs text-[var(--text)]">
            Organise project tasks, track deadlines, and see work move through each stage.
          </p>
        </div>
        {mobileProjectSwitcher}
      </div>
    </header>
  );
}

function ProjectSwitcher({ projectId, projects, onSelectProject, onOpenGithubImport, compact = false, triggerRef, allowShortcuts = false }) {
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
        ref={(node) => {
          buttonRef.current = node;
          if (triggerRef) triggerRef.current = node;
        }}
        type="button"
        aria-expanded={open}
        aria-controls={optionsId}
        aria-keyshortcuts={allowShortcuts ? 's' : undefined}
        onClick={() => setOpen((value) => !value)}
        aria-label={compact ? 'Switch project' : undefined}
        title={compact ? 'Switch project' : allowShortcuts ? 'Switch Projects (S)' : undefined}
        className={compact
          ? 'kanban-button kanban-button-square rounded-full text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
          : `${headerButtonClass} ${filledButtonClass} items-stretch overflow-hidden shadow-2xs transition-opacity hover:opacity-90`}
      >
        {compact ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" /></svg>
        ) : (
          <>
            <span className="flex items-center px-2.5">Switch Projects</span>
            <span className="flex w-[calc(var(--kanban-control-size)-2px)] shrink-0 items-center justify-center border-l border-[var(--border-strong)]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </>
        )}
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
        {onOpenGithubImport && (
          <li className="mt-1 border-t border-[var(--border)] pt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenGithubImport();
              }}
              className="flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--social-bg)]"
            >
              + Import GitHub Issues…
            </button>
          </li>
        )}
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
  githubRepo = null,
  onOpenGithubImport,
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
      githubRepo={githubRepo}
      onOpenGithubImport={onOpenGithubImport}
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
  githubRepo,
  onOpenGithubImport,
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
  const taskSearchRef = useRef(null);
  const mobileTaskSearchRef = useRef(null);
  const projectSwitcherBtnRef = useRef(null);
  const mobileProjectSwitcherBtnRef = useRef(null);
  const colourKeyBtnRef = useRef(null);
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

  const selectView = useCallback((nextView) => {
    setView(nextView);
    const [route, query] = window.location.hash.slice(1).split('?');
    if (route.toLowerCase() !== 'kanban') return;
    const params = new URLSearchParams(query);
    params.set('view', nextView);
    window.location.hash = `kanban?${params}`;
  }, []);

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
    maybeShowShortcutsHint({
      allowShortcuts: prefs.allowShortcuts,
      mobileShortcuts: prefs.mobileShortcuts,
      notifyFn: notify,
    });
  }, [prefs.allowShortcuts, prefs.mobileShortcuts]);

  useEffect(() => {
    const onNewTaskShortcut = (event) => {
      // Mark handled so App.jsx does not navigate away when ProjectBoard is mounted inline under #projects.
      event.preventDefault();
      if (!board || lock.current) return;
      if (!canCreateTasks) {
        notify('You have read-only access on this board.', 'info');
        return;
      }
      if (view === 'milestones') {
        selectView('board');
      }
      setFeedback(null);
      setEditing({
        task: null,
        status: 'todo',
      });
    };

    window.addEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
    return () => window.removeEventListener(KANBAN_NEW_TASK_EVENT, onNewTaskShortcut);
  }, [board, view, canCreateTasks, selectView]);

  useEffect(() => {
    if (!board) return undefined;
    const canSwitchProjects = projects.length > 0 && Boolean(onSelectProject);

    const onKeyDown = (event) => {
      if (
        !canFireSingleKeyShortcut(event, {
          allowShortcuts: prefs.allowShortcuts,
          mobileShortcuts: prefs.mobileShortcuts,
        })
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === '/' && view !== 'milestones') {
        event.preventDefault();
        const searchTarget =
          taskSearchRef.current?.offsetParent !== null
            ? taskSearchRef.current
            : mobileTaskSearchRef.current;
        searchTarget?.focus();
        searchTarget?.select?.();
      } else if (key === 'b') {
        event.preventDefault();
        selectView('board');
      } else if (key === 'c') {
        event.preventDefault();
        selectView('calendar');
      } else if (key === 'm') {
        event.preventDefault();
        selectView('milestones');
      } else if (key === 'f' && view !== 'milestones') {
        if (!currentUserEmail) return;
        event.preventDefault();
        const nextAssignee = filters.assignee === currentUserEmail ? '*' : currentUserEmail;
        setFilters((current) => ({ ...current, assignee: nextAssignee }));
        notify(
          nextAssignee === '*' ? 'Showing all assignees.' : 'Filtered to tasks assigned to you.',
          'info',
        );
      } else if (key === 'o' && view !== 'milestones') {
        event.preventDefault();
        const nextDue = filters.due === 'overdue' ? 'all' : 'overdue';
        setFilters((current) => ({ ...current, due: nextDue }));
        notify(
          nextDue === 'overdue' ? 'Filtered to overdue tasks.' : 'Showing all due dates.',
          'info',
        );
      } else if (key === 'x' && view !== 'milestones' && hasTaskFilters(filters)) {
        event.preventDefault();
        setFilters({ ...EMPTY_FILTERS });
        notify('Board filters cleared.', 'info');
      } else if (key === 's' && canSwitchProjects) {
        event.preventDefault();
        const switcherTarget =
          projectSwitcherBtnRef.current?.offsetParent !== null
            ? projectSwitcherBtnRef.current
            : mobileProjectSwitcherBtnRef.current;
        switcherTarget?.click();
        switcherTarget?.focus();
      } else if (key === 'k' && view === 'board') {
        event.preventDefault();
        colourKeyBtnRef.current?.click();
        colourKeyBtnRef.current?.focus();
      } else if (key === 'e' && view === 'board') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(KANBAN_TOGGLE_COLUMNS_EVENT, { detail: { projectId } }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    board,
    view,
    filters,
    currentUserEmail,
    projects.length,
    onSelectProject,
    projectId,
    prefs.allowShortcuts,
    prefs.mobileShortcuts,
    selectView,
  ]);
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

  async function saveTask(fields, promptRecord = null, milestoneChanges = []) {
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

      if (Object.keys(permittedFields).length === 0 && !promptRecord && !milestoneChanges.length) {
        setEditing(null);
        return previous;
      }
    } else {
      permittedFields = { ...fields };

      if (!canAssignTasks) {
        delete permittedFields.assigneeUserId;
      }
    }

    function updateSavedTask(task) {
      setBoard((current) => ({
        ...current,
        tasks: current.tasks.some(({ id }) => id === task.id)
          ? current.tasks.map((item) => item.id === task.id ? task : item)
          : [...current.tasks, task],
      }));
    }

    return mutate(
      async () => {
        let task;
        if (previous && Object.keys(permittedFields).length === 0) task = previous;
        else task = previous
          ? await api.updateTask(projectId, previous.id, permittedFields)
          : await api.createTask(projectId, permittedFields);

        if (promptRecord) {
          const record = await api.saveTaskPromptRecord(projectId, task.id, null, promptRecord);
          task = {
            ...task,
            context: record.briefing,
            contextTool: record.tool || null,
            contextUpdatedAt: record.updatedAt || record.createdAt,
          };
        }
        if (milestoneChanges.length) {
          try {
            for (const { id, linked } of milestoneChanges) {
              await api.setMilestoneTaskLink(projectId, id, task.id, linked);
            }
          } catch (issue) {
            // Preserve the saved task ID so retrying the link cannot create another task.
            if (active.current) {
              updateSavedTask(task);
              setEditing((current) => ({ ...current, task }));
              window.dispatchEvent(new Event('taskschange'));
            }
            throw new Error(`Task saved. Could not update all milestone links. ${issue.message}`, { cause: issue });
          }
        }
        return task;
      },
      (task) => {
        updateSavedTask(task);

        const savedMessage = previous
          ? 'Task saved.'
          : 'Task created.';

        setFeedback({
          taskId: task.id,
          message: savedMessage,
        });
        notify(savedMessage);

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
      notify('You do not have permission to move this task.', 'error');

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

          const movedMessage = `Moved to ${
            STAGES.find(
              (stage) => stage.id === task.status
            )?.label || task.status
          }.`;

          setFeedback({
            taskId: id,
            message: movedMessage,
          });
          notify(movedMessage);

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
        const moveFailure = `${error.message} Task remains in ${
          STAGES.find(
            (stage) => stage.id === previous.status
          )?.label || previous.status
        }. Drag again to retry.`;

        setFeedback({
          taskId: id,
          error: true,
          message: moveFailure,
        });
        notify(moveFailure, 'error');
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
      notify('You do not have permission to assign tasks.', 'error');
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
          notify('Assignee updated.');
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
      notify(error.message, 'error');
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
    notify(message);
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
        notify('Deliverable links saved.');
      }
    ).catch((error) => {
      notify(error.message, 'error');
      throw error;
    });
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
        className="prototype-kanban kanban-project-page"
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
      className="prototype-kanban kanban-project-page"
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
        githubRepo={githubRepo}
        mobileProjectSwitcher={canSwitchProjects ? <div className="ml-auto shrink-0 sm:hidden"><ProjectSwitcher compact projectId={projectId} projects={projects} onSelectProject={onSelectProject} onOpenGithubImport={onOpenGithubImport} triggerRef={mobileProjectSwitcherBtnRef} allowShortcuts={prefs.allowShortcuts} /></div> : null}
      />

      <KanbanViewControls
        id={viewId}
        view={view}
        onSelectView={selectView}
        onAddTask={() => createTask()}
        busy={saving || !canCreateTasks}
        allowShortcuts={prefs.allowShortcuts}
      >
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {view === 'board' && <div className="hidden sm:block"><KanbanColourKey buttonClass={headerButtonClass} buttonRef={colourKeyBtnRef} allowShortcuts={prefs.allowShortcuts} /></div>}
          <button
            type="button"
            onClick={openShortcutsModal}
            aria-haspopup="dialog"
            aria-keyshortcuts={prefs.allowShortcuts ? '?' : undefined}
            title={prefs.allowShortcuts ? 'Keyboard shortcuts (?)' : 'Keyboard shortcuts'}
            className={`${headerButtonClass} hidden items-center gap-1.5 bg-[var(--bg)] px-2.5 text-[var(--text-h)] hover:bg-[var(--code-bg)] sm:inline-flex`}
          >
            <span>Shortcuts</span>
            <kbd
              aria-hidden="true"
              className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
            >
              ?
            </kbd>
          </button>
          {onOpenGithubImport && (
            <button
              type="button"
              onClick={onOpenGithubImport}
              aria-haspopup="dialog"
              className={`${headerButtonClass} hidden px-3 sm:inline-flex`}
            >
              Import GitHub Issues
            </button>
          )}
          {canSwitchProjects && (
            <div className="hidden sm:block"><ProjectSwitcher projectId={projectId} projects={projects} onSelectProject={onSelectProject} onOpenGithubImport={onOpenGithubImport} triggerRef={projectSwitcherBtnRef} allowShortcuts={prefs.allowShortcuts} /></div>
          )}
        </div>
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

      {view !== 'milestones' && (
        <TaskFilters
          filters={filters}
          members={members}
          onChange={setFilters}
          compactSpacing={view === 'board'}
          searchInputRef={taskSearchRef}
          mobileSearchInputRef={mobileTaskSearchRef}
          allowShortcuts={prefs.allowShortcuts}
        />
      )}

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
          <div className="kanban-board-container">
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
              allowShortcuts={prefs.allowShortcuts}
              mobileShortcuts={prefs.mobileShortcuts}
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
            <ProjectMilestones projectId={projectId} tasks={board.tasks} members={members} canEdit={canCreateTasks} />
          )}
        </div>
      </div>

      {editing && (
        <TaskModal
          task={editing.task}
          milestoneProjectId={projectId}
          canLinkMilestones={canCreateTasks}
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
