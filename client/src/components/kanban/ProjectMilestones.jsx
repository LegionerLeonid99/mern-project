// Project milestones, linked-task progress, and milestone editing and review dialogs.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronIcon, PlusIcon, WarningIcon } from './kanbanIcons.jsx';
import MilestoneCardText from './MilestoneCardText.jsx';
import ExpandableTaskText from './ExpandableTaskText.jsx';
import { DATE_LABEL, milestoneShortDate } from './kanbanDates.js';
import { filledButtonClass, headerButtonClass, retryButtonClass } from './kanbanViewConstants.js';
import {
  assigneeDisplayName,
  findMemberByAssignee,
  localDate,
  stageLabel,
} from '../../utils/kanban.js';
import { dateParts } from '../../utils/deadline.js';
import * as api from '../../api/tasks.js';
import useKanbanLoad from '../../utils/useKanbanLoad.js';
import useKanbanSave from '../../utils/useKanbanSave.js';
import KanbanDialog, {
  KanbanDialogActions,
  KanbanDialogClose,
  KanbanDialogLayout,
} from './KanbanDialog.jsx';
import { notify } from '../../utils/toasts.js';

function MilestoneDialog({
  milestone,
  tasks,
  reviewers,
  onSave,
  onDelete,
  onClose,
  canEdit = false,
}) {
  const id = useId();
  const { lock: pending, busy, error, setError, run } = useKanbanSave();
  const cancelRef = useRef(null);
  const reviewerSelectRef = useRef(null);
  const [confirming, setConfirming] = useState(false);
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
  const formClass = 'kanban-form-control w-full px-3 text-sm';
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

    await run(async () => {
      if (confirming) await onDelete(milestone._id);
      else await onSave(milestone?._id, draft);
      onClose();
    });
  }

  function cancel() {
    if (pending.current) return;
    if (confirming) {
      setConfirming(false);
      setError('');
    } else onClose();
  }

  return (
    <KanbanDialog titleId={`${id}-heading`} onEscape={cancel}>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="min-w-0">
          <KanbanDialogLayout>
            <header className="flex items-center justify-between gap-3">
              <h2 id={`${id}-heading`}>
                {confirming
                  ? 'Delete milestone'
                  : milestone
                    ? canEdit
                      ? 'Edit milestone'
                      : 'View milestone'
                    : 'Add milestone'}
              </h2>
              {!confirming && <KanbanDialogClose label="Close milestone dialog" onClick={cancel} />}
            </header>
            <div className="kanban-dialog-fields">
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
                  {titleError && (
                    <p id={`${id}-title-error`} role="alert" className="text-sm">
                      {titleError}
                    </p>
                  )}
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
                        onChange={(event) =>
                          setDraft({ ...draft, definitionOfDone: event.target.value })
                        }
                        className={textareaClass}
                      />
                    </label>
                    <label className="flex min-h-8 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft.requiresReview}
                        disabled={!canEdit}
                        onChange={(event) =>
                          setDraft({ ...draft, requiresReview: event.target.checked })
                        }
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
                        onChange={(event) =>
                          setDraft({ ...draft, reviewerId: event.target.value || null })
                        }
                        className={fieldClass}
                      >
                        <option value="" disabled>
                          Select a reviewer
                        </option>
                        {reviewers.map(({ id, name }) => (
                          <option key={id} value={id}>
                            {name || id}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <fieldset className="min-w-0">
                    <legend className="mb-1 text-sm font-semibold">Related tasks</legend>
                    {canEdit && milestone?.missingTaskCount > 0 && (
                      <p className="mb-2 text-sm">
                        Some linked tasks were deleted. Saving removes those links.
                      </p>
                    )}
                    {taskOptions.size === 0 ? (
                      <p className="text-sm text-[var(--text)]">
                        No tasks available in this project.
                      </p>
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
                              <span className="min-w-0 break-words">
                                {task.title}
                                {task.archived ? ' (Archived)' : ''}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </fieldset>
                </>
              )}
              {error && (
                <p role="alert" className="text-sm">
                  {error}
                </p>
              )}
            </div>
            <KanbanDialogActions>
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
                  {busy
                    ? confirming
                      ? 'Deleting…'
                      : 'Saving…'
                    : confirming
                      ? 'Delete milestone'
                      : 'Save'}
                </button>
              )}
            </KanbanDialogActions>
          </KanbanDialogLayout>
        </fieldset>
      </form>
    </KanbanDialog>
  );
}

function MilestoneReviewDialog({ milestone, reopen, onSubmit, onClose }) {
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
      await onSubmit(
        milestone._id,
        reopen ? { status: 'incomplete' } : { status: 'complete', reviewerNotes: notes },
      );
      onClose();
    } catch (failure) {
      setError(failure.message);
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <KanbanDialog
      titleId={headingId}
      onEscape={() => {
        if (!lock.current) onClose();
      }}
    >
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="min-w-0">
          <KanbanDialogLayout>
            <header>
              <h2 id={headingId}>{reopen ? 'Reopen milestone' : action}</h2>
            </header>
            <div className="kanban-dialog-fields">
              <p className="break-words text-sm">{milestone.title}</p>
              {reopen ? (
                <p className="text-sm">
                  Reopening this milestone clears its achievement record and reviewer notes.
                </p>
              ) : (
                <label className="block space-y-1 text-sm">
                  <span>Reviewer notes (optional)</span>
                  <textarea
                    autoFocus
                    rows={3}
                    maxLength={2000}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    className="kanban-form-control w-full px-3 py-2"
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="text-sm">
                  {error}
                </p>
              )}
            </div>
            <KanbanDialogActions>
              <button autoFocus={reopen} type="button" onClick={onClose} className={actionClass}>
                Cancel
              </button>
              <button type="submit" className={`${actionClass} ${filledButtonClass}`}>
                {busy ? 'Saving…' : action}
              </button>
            </KanbanDialogActions>
          </KanbanDialogLayout>
        </fieldset>
      </form>
    </KanbanDialog>
  );
}

const milestoneProgressClass =
  'block h-2 appearance-none overflow-hidden rounded-full bg-[var(--milestone-track,var(--border))] [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-[var(--milestone-track,var(--border))] [&::-webkit-progress-value]:bg-current';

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
      className={
        lowPriority
          ? 'kanban-badge kanban-priority-badge kanban-priority-low'
          : 'kanban-badge kanban-deadline-label'
      }
    >
      {children}
    </span>
  );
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
  return days === 0
    ? 'Today'
    : `${milestoneDayCount(Math.abs(days))} ${days < 0 ? 'overdue' : 'left'}`;
}

function MilestoneConclusion({ achieved, achievedOn, completedAt, target, targetDate, now }) {
  if (achieved) {
    const daysLate = achievedOn && target ? milestoneDayDifference(achievedOn, target.date) : 0;
    return (
      <p title={target && `Target date: ${DATE_LABEL.format(target.date)}`}>
        Achieved
        {achievedOn && (
          <>
            {' '}
            <time dateTime={completedAt}>
              {milestoneShortDate(achievedOn, now, { includeYear: true })}
            </time>
          </>
        )}
        {daysLate > 0 && (
          <span className="text-[var(--kanban-due-warning)]">
            {' '}
            · {milestoneDayCount(daysLate)} late
          </span>
        )}
      </p>
    );
  }
  if (!target) return <p>No target date</p>;

  const daysLeft = milestoneDayDifference(target.date, now);
  return (
    <p title={DATE_LABEL.format(target.date)}>
      {daysLeft < 0 ? (
        <span className="text-[var(--kanban-due-overdue)]">
          {milestoneDayCount(-daysLeft)} overdue
        </span>
      ) : daysLeft === 0 ? (
        <>
          Due <time dateTime={targetDate}>today</time>
        </>
      ) : (
        <>
          Due <time dateTime={targetDate}>{milestoneShortDate(target.date, now)}</time> ·{' '}
          {milestoneDayCount(daysLeft)} left
        </>
      )}
    </p>
  );
}

function ProjectMilestones({ projectId, tasks, members, canEdit = false }) {
  const load = useCallback((signal) => api.loadMilestones(projectId, signal), [projectId]);
  const { data, status, message, updateData, refresh, retry } = useKanbanLoad(load, tasks);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);
  const [expandedTasks, setExpandedTasks] = useState(() => new Set());
  const taskListId = useId();
  const afterReviewFocus = useRef(null);

  useEffect(() => {
    if (!review && afterReviewFocus.current) {
      afterReviewFocus.current.focus();
      afterReviewFocus.current = null;
    }
  }, [review]);

  async function saveMilestone(id, fields) {
    const saved = await api.saveMilestone(projectId, id, fields);
    updateData((current) => ({
      ...current,
      items: id
        ? current.items.map((item) => (item._id === id ? saved : item))
        : [...current.items, saved],
    }));
    refresh();
    const milestoneNotice =
      fields.status === 'complete'
        ? 'Milestone achieved.'
        : fields.status === 'incomplete'
          ? 'Milestone reopened.'
          : id
            ? 'Milestone updated.'
            : 'Milestone created.';
    setNotice(milestoneNotice);
    notify(milestoneNotice);
  }

  async function deleteMilestone(id) {
    await api.deleteMilestone(projectId, id);
    updateData((current) => ({
      ...current,
      items: current.items.filter((item) => item._id !== id),
    }));
    refresh();
    setNotice('Milestone deleted.');
    notify('Milestone deleted.');
  }

  const items = [...(data?.items ?? [])].sort(
    (first, second) =>
      (first.targetDate || '9999-99-99').localeCompare(second.targetDate || '9999-99-99') ||
      (first.createdAt ?? '').localeCompare(second.createdAt ?? ''),
  );
  const projectTasks = new Map(
    items.flatMap(({ linkedTasks }) => linkedTasks.map((task) => [task._id, task])),
  );
  const achievedCount = items.filter(({ status }) => status === 'complete').length;
  const completedTaskCount = [...projectTasks.values()].filter(
    ({ status }) => status === 'done',
  ).length;
  const now = new Date();

  return (
    <section aria-label="Project milestones">
      <div
        className={`${items.length > 0 ? 'mb-1.5' : 'mb-4'} flex items-center justify-between gap-3`}
      >
        <div>
          <h2 className="!m-0 !text-base !font-semibold !tracking-normal">Milestones</h2>
          {status === 'success' && (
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
            disabled={status !== 'success'}
            aria-label="Add milestone"
            title="Add milestone"
            className={`${headerButtonClass} ${filledButtonClass} kanban-button-square disabled:opacity-50 sm:w-auto sm:px-2.5`}
          >
            <PlusIcon className="size-4 sm:hidden" />
            <span className="hidden sm:inline">Add Milestone</span>
          </button>
        )}
      </div>
      {status === 'success' && items.length > 0 && (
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
      <p role="status" className="sr-only">
        {notice}
      </p>
      {status === 'loading' && (
        <p role="status" className="text-sm">
          Loading milestones…
        </p>
      )}
      {status === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">
            {message}
          </p>
          <button type="button" className={retryButtonClass} onClick={() => retry()}>
            Retry
          </button>
        </div>
      )}
      {status === 'success' &&
        (items.length ? (
          <ul className="space-y-3">
            {items.map((milestone) => {
              const {
                _id,
                title,
                targetDate,
                linkedTasks,
                achievedTaskIds,
                description,
                definitionOfDone,
                effectiveReviewer,
                requiresReview,
                reviewerNotes,
                completedAt,
                missingTaskCount,
              } = milestone;
              const target = dateParts(targetDate);
              const done = linkedTasks.filter((task) => task.status === 'done').length;
              const achieved = milestone.status === 'complete';
              const achievedOn = completedAt ? new Date(completedAt) : null;
              const changed =
                achieved &&
                (done !== linkedTasks.length ||
                  Boolean(
                    completedAt &&
                    (achievedTaskIds.length !== linkedTasks.length ||
                      linkedTasks.some((task) => !achievedTaskIds.includes(task._id))),
                  ));
              const orderedTasks = [...linkedTasks].sort(
                (a, b) => Number(a.status === 'done') - Number(b.status === 'done'),
              );
              const canReview = achieved ? milestone.canWithdraw : milestone.canConfirm;
              const missingReviewer = requiresReview && !effectiveReviewer;
              const noTasks = linkedTasks.length === 0;
              const readyForReview =
                !achieved && !noTasks && !missingTaskCount && done === linkedTasks.length;
              const overdue = !achieved && target && milestoneDayDifference(target.date, now) < 0;
              const showTasks = expandedTasks.has(_id);
              const panelId = `${taskListId}-${_id}`;
              let reviewHint;
              if (!canReview) {
                if (missingReviewer) reviewHint = 'Assign a reviewer first.';
                else if (!achieved && missingTaskCount)
                  reviewHint = 'Remove deleted task links first.';
                else if (!achieved && done < linkedTasks.length)
                  reviewHint = 'Finish all linked tasks first.';
                else reviewHint = 'Only the assigned reviewer can perform this action.';
              }

              return (
                <li
                  key={_id}
                  className={`cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 py-3 [overflow-wrap:anywhere]${canEdit ? ' hover:bg-[var(--accent-bg)]' : ''}`}
                  style={{
                    '--milestone-track':
                      'light-dark(color-mix(in srgb, var(--border-strong) 35%, var(--border)), var(--border))',
                  }}
                  onClick={(event) => {
                    if (event.target.closest('button, summary, [data-milestone-task-scroll]'))
                      return;
                    event.currentTarget.querySelector('[data-milestone-details]')?.focus();
                    setEditing({ milestone });
                  }}
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_fit-content(66%)] items-start gap-x-2 sm:gap-x-4">
                    <ExpandableTaskText
                      as="h3"
                      label="milestone title"
                      lines={1}
                      text={title}
                      className="text-sm font-semibold leading-snug text-[var(--text-h)]"
                    />
                    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                      <MilestoneBadge tone={achieved ? 'success' : done > 0 ? 'low' : 'neutral'}>
                        {achieved ? 'Achieved' : done > 0 ? 'In progress' : 'Not started'}
                      </MilestoneBadge>
                      {readyForReview && (
                        <MilestoneBadge tone="success">Ready for Review</MilestoneBadge>
                      )}
                      {overdue && <MilestoneBadge tone="danger">Overdue</MilestoneBadge>}
                      {missingReviewer && (
                        <MilestoneBadge tone="danger">Missing reviewer</MilestoneBadge>
                      )}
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

                  {description && <MilestoneCardText label="Description" text={description} />}
                  {definitionOfDone && (
                    <MilestoneCardText label="Done when" text={definitionOfDone} />
                  )}

                  <div className="mt-1 text-xs text-[var(--text-h)]">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-controls={panelId}
                        aria-expanded={showTasks}
                        className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        onClick={() =>
                          setExpandedTasks((current) => {
                            const next = new Set(current);
                            if (next.has(_id)) next.delete(_id);
                            else next.add(_id);
                            return next;
                          })
                        }
                      >
                        {showTasks ? 'Hide tasks' : 'Show tasks'}
                        <ChevronIcon size={16} className={showTasks ? 'rotate-180' : undefined} />
                      </button>
                      <span className="shrink-0 tabular-nums text-[var(--text)]">
                        {done}/{linkedTasks.length} tasks
                      </span>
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
                        <div
                          data-milestone-task-scroll
                          className="min-w-0 cursor-auto"
                          role="region"
                          aria-label={`Linked tasks for ${title}`}
                        >
                          <table className="w-full table-fixed text-left [overflow-wrap:anywhere]">
                            <colgroup>
                              <col />
                              <col className="w-1/5" />
                              <col className="w-1/4" />
                              <col className="w-1/4" />
                            </colgroup>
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
                                const assigneeLabel = assigneeDisplayName(
                                  assignee,
                                  task.assigneeUserId?.includes('@')
                                    ? task.assigneeUserId
                                    : undefined,
                                );
                                const due = dateParts(task.dueDate);
                                return (
                                  <tr key={task._id} className="align-top">
                                    <td className="py-1 pr-2 sm:pr-3">
                                      <span className="block truncate" title={task.title}>
                                        {task.title}
                                      </span>
                                      {task.archived && <span>(Archived)</span>}
                                    </td>
                                    <td className="py-1 pr-2 sm:pr-3">
                                      {stageLabel(task.status) ?? task.status}
                                    </td>
                                    <td className="py-1 pr-2 sm:pr-3">{assigneeLabel}</td>
                                    <td className="py-1">
                                      {due ? (
                                        <>
                                          Due{' '}
                                          <time
                                            dateTime={task.dueDate}
                                            title={DATE_LABEL.format(due.date)}
                                          >
                                            {milestoneShortDate(due.date, now, {
                                              includeYear: true,
                                            })}
                                          </time>{' '}
                                          · {milestoneDaysRemaining(due, now)}
                                        </>
                                      ) : (
                                        'No due date'
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="pb-2">No linked tasks</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 border-t border-[var(--milestone-track)] pt-1.5 text-xs text-[var(--text)]">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
                        {requiresReview &&
                          (missingReviewer ? (
                            <span className="inline-flex min-h-6 items-center gap-1 text-[var(--kanban-bug)]">
                              <WarningIcon size={12} />
                              Missing reviewer
                            </span>
                          ) : (
                            <span className="inline-flex min-h-6 items-center gap-1">
                              <svg
                                aria-hidden="true"
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                              >
                                <circle cx="12" cy="7" r="4" />
                                <path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
                              </svg>
                              Reviewer: {effectiveReviewer.name || effectiveReviewer.id}
                            </span>
                          ))}
                        {noTasks && (
                          <span className="inline-flex min-h-6 items-center gap-1 text-[var(--kanban-bug)]">
                            <WarningIcon size={12} className="shrink-0" />
                            No linked tasks
                          </span>
                        )}
                        {reviewerNotes && (
                          <details className="group min-w-0 max-w-full sm:max-w-64">
                            <summary className="flex min-h-6 cursor-pointer list-none items-center gap-1 rounded-sm [&::-webkit-details-marker]:hidden">
                              <svg
                                aria-hidden="true"
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="shrink-0"
                              >
                                <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM7 8h10M7 12h6" />
                              </svg>
                              <span className="sr-only">Reviewer notes:</span>
                              <span className="min-w-0 truncate group-open:whitespace-pre-wrap group-open:[overflow-wrap:anywhere]">
                                {reviewerNotes}
                              </span>
                              <ChevronIcon
                                size={12}
                                className="ml-auto shrink-0 group-open:rotate-180"
                              />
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
                              aria-describedby={
                                !canReview && reviewHint ? `${panelId}-review-hint` : undefined
                              }
                              title={reviewHint}
                              className="min-h-6 rounded-sm px-1 hover:text-[var(--text-h)] aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                              onClick={(event) => {
                                if (!canReview) return;
                                setNotice('');
                                setReview({
                                  milestone,
                                  reopen: achieved,
                                  fallback: event.currentTarget
                                    .closest('li')
                                    ?.querySelector('[data-milestone-details]'),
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
                        {missingTaskCount === 1
                          ? 'One linked task was deleted.'
                          : `${missingTaskCount} linked tasks were deleted.`}
                        {canEdit && ' Open Edit and save to remove deleted links.'}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-sm text-[var(--text)]">
            No milestones in this project yet.
          </p>
        ))}
      {editing && (
        <MilestoneDialog
          milestone={editing.milestone}
          tasks={tasks}
          reviewers={data?.reviewers}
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

export default ProjectMilestones;
