// Handles task editing, assignment, briefing publication, and destructive confirmations.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { TaskType } from './TaskCard.jsx';
import KanbanDialog, {
  KanbanDialogActions,
  KanbanDialogClose,
  KanbanDialogLayout,
} from './KanbanDialog.jsx';
import {
  canonicalAssigneeEmail,
  CONTEXT_TEMPLATE,
  findMemberByAssignee,
  hasRealBriefing,
  TASK_PRIORITIES,
  TASK_TITLE_MAX_LENGTH,
} from '../../utils/kanban.js';

const taskTitleValidationMessage = `Title must be non-empty text of at most ${TASK_TITLE_MAX_LENGTH} characters.`;
import { loadMilestones, saveCurrentBriefing, saveTaskPromptRecord } from '../../api/tasks.js';
import TaskComments from './TaskComments.jsx';
import { readableDate } from './kanbanDates.js';
import { taskButtonClass } from './kanbanViewConstants.js';
import TaskPromptRecords from './TaskPromptRecords.jsx';
import { isMac, saveShortcutAria, saveShortcutLabel } from '../../utils/platform.js';
import { usePreferences } from '../../utils/preferences.js';

const emptyBriefing = { briefing: CONTEXT_TEMPLATE, tool: '', outcome: '', note: '' };

function briefingFields({ briefing, tool, outcome, note }) {
  return {
    briefing: briefing.trim() || CONTEXT_TEMPLATE.trim(),
    tool: tool.trim() || null,
    outcome: outcome || null,
    note: note.trim(),
  };
}

function currentBriefingFields(value) {
  const fields = briefingFields(value);
  return !fields.tool &&
    !fields.outcome &&
    !fields.note &&
    fields.briefing === CONTEXT_TEMPLATE.trim()
    ? null
    : fields;
}

const taskTypes = [
  { id: 'feature', label: 'Feature', accent: 'var(--kanban-feature)' },
  { id: 'bug', label: 'Bug', accent: 'var(--kanban-bug)' },
];
const taskPriorities = TASK_PRIORITIES.map((option) => ({
  ...option,
  className: `kanban-priority-${option.id}`,
  accent: 'var(--kanban-priority-ink)',
}));
const taskStatusAccent = {
  'in-progress': 'var(--kanban-priority-ink)',
  review: 'var(--kanban-due-warning)',
  done: 'var(--kanban-due-safe)',
};

function TaskBadgeChoices({ label, options, value, onChange, disabled, renderBadge }) {
  return (
    <fieldset disabled={disabled} className="min-w-0 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span aria-hidden="true">{label}</span>
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {options.map((option) => {
            const selected = value === option.id;
            const accent = option.accent ?? 'var(--text-h)';
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                className={`kanban-badge shrink-0 bg-[var(--bg)] text-[var(--text-h)] disabled:opacity-60 ${option.className ?? ''}`}
                style={
                  selected
                    ? {
                        color: accent,
                        borderColor: accent,
                        background: `color-mix(in srgb, ${accent} 12%, transparent)`,
                      }
                    : undefined
                }
                onClick={() => onChange(option.id)}
              >
                {renderBadge ? renderBadge(option) : option.label}
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

export default function TaskModal({
  task,
  stages,
  team,
  eligibleAssignees,
  initialStatus,
  initialDueDate = '',
  onSave,
  confirmReassignment,
  onDelete,
  onArchive,
  onClose,
  canEditContent = false,
  canPublishForAssignee,
  canAssign = false,
  canDelete = false,
  canSave = false,
  milestoneProjectId = task?.projectId,
  canLinkMilestones = false,
}) {
  const dialogRef = useRef(null);
  const formId = useId();
  const [prefs] = usePreferences();
  // Prevent repeated submits while saving or waiting for reassignment confirmation.
  const submitting = useRef(false);
  const publishOnSubmit = useRef(false);
  const briefingRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [briefingInvalid, setBriefingInvalid] = useState(false);
  const [milestones, setMilestones] = useState(null);
  const [milestoneError, setMilestoneError] = useState('');
  const [milestoneAttempt, setMilestoneAttempt] = useState(0);
  const [milestoneSelections, setMilestoneSelections] = useState({});

  useEffect(() => {
    if (!milestoneProjectId) return;
    const controller = new AbortController();
    loadMilestones(milestoneProjectId, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) {
          setMilestones(items);
          setMilestoneError('');
        }
      },
      (issue) => {
        if (!controller.signal.aborted) setMilestoneError(issue.message);
      },
    );
    return () => controller.abort();
  }, [milestoneProjectId, milestoneAttempt]);

  const [draft, setDraft] = useState(() => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    type: task?.type ?? 'feature',
    status: task?.status ?? initialStatus ?? stages[0].id,
    assigneeUserId: task?.assigneeUserId ?? '',
    priority: task?.priority ?? '',
    dueDate: task ? (task.dueDate ?? '') : initialDueDate,
  }));
  const [briefing, setBriefing] = useState(emptyBriefing);
  const [creating] = useState(() => !task);
  const canPublishOnCreate =
    creating && canPublishForAssignee(canAssign ? draft.assigneeUserId : task?.assigneeUserId);
  const persistedBriefing = useRef(task ? undefined : null);
  const receiveCurrentBriefing = useCallback((record, published = false) => {
    if (!published && persistedBriefing.current !== undefined) return;
    const value = record
      ? {
          briefing: record.briefing || CONTEXT_TEMPLATE,
          tool: record.tool || '',
          outcome: record.outcome || '',
          note: record.note || '',
        }
      : emptyBriefing;
    persistedBriefing.current = currentBriefingFields(value);
    setBriefing(value);
  }, []);

  function updateBriefing(field, value) {
    setBriefing((current) => ({ ...current, [field]: value }));
  }

  async function publishBriefing({ projectId, id }) {
    const record = await saveTaskPromptRecord(projectId, id, null, briefingFields(briefing));
    receiveCurrentBriefing(null, true);
    return record;
  }

  async function publishExistingBriefing() {
    if (submitting.current) throw new Error('Please wait for the current save to finish.');
    submitting.current = true;
    try {
      return await publishBriefing(task);
    } finally {
      submitting.current = false;
    }
  }

  const [requestedAction, setAction] = useState(null);
  const [confirmation, setConfirmation] = useState('');
  const confirmationRef = useRef(null);
  const canArchive = Boolean(task && task.status === 'done' && onArchive && canEditContent);
  const action =
    (requestedAction === 'delete' && !canDelete) || (requestedAction === 'archive' && !canArchive)
      ? null
      : requestedAction;
  const deleting = action === 'delete';
  const archiving = action === 'archive';
  const actionLabel = deleting ? 'Delete task' : 'Archive task';
  const confirmationPhrase = action && task ? `${action} ${task.title}` : '';

  const assignmentOnly = Boolean(task && !canEditContent && canAssign);
  const readOnly = !canEditContent && !canAssign;
  const selectedAssignee =
    canonicalAssigneeEmail(draft.assigneeUserId, team) || draft.assigneeUserId;
  const showCurrentAssignee =
    selectedAssignee && !eligibleAssignees.some(({ email }) => email === selectedAssignee);

  const taskNumberSuffix = task?.taskNumber ? ` #${String(task.taskNumber).padStart(2, '0')}` : '';
  const modalTitle = task
    ? canEditContent
      ? `Edit Task${taskNumberSuffix}`
      : assignmentOnly
        ? `Assign Task${taskNumberSuffix}`
        : `View Task${taskNumberSuffix}`
    : 'Add Task';

  useEffect(() => {
    if (action) confirmationRef.current?.focus();
  }, [action]);

  function confirmAction(nextAction) {
    if (nextAction === 'delete' && !canDelete) return;
    if (nextAction === 'archive' && !canArchive) return;
    setSaveError('');
    setConfirmation('');
    setAction(nextAction);
  }

  function cancelAction() {
    const previousAction = action;
    setSaveError('');
    setAction(null);
    setConfirmation('');
    requestAnimationFrame(() => {
      dialogRef.current?.querySelector(`[data-task-action="${previousAction}"]`)?.focus();
    });
  }

  const [error, setError] = useState('');

  function update(event) {
    const { name, value } = event.target;

    if (name === 'assigneeUserId') {
      if (!canAssign) return;
    } else if (!canEditContent) {
      return;
    }

    setDraft((current) => ({
      ...current,
      [name]: value,
    }));

    if (name === 'title') setError('');
  }

  function showTitleError(message) {
    setError(message);
    setSaveError('');
    // Wait for the pending fieldset to be enabled again after an API error.
    requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog?.open) return;
      dialog.scrollTop = 0;
      dialog.querySelector('#task-title')?.focus();
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;

    if (deleting && !canDelete) {
      setSaveError('You do not have permission to delete tasks.');
      return;
    }
    if (archiving && !canArchive) {
      setSaveError('Only completed tasks can be archived.');
      return;
    }
    if (action && (!task || confirmation !== confirmationPhrase)) return;

    if (!action && !canSave) {
      setSaveError('You do not have permission to modify this task.');
      return;
    }

    const title = draft.title.trim();
    if (!action && canEditContent) {
      const titleError = !title
        ? 'Enter a task title.'
        : title.length > TASK_TITLE_MAX_LENGTH
          ? taskTitleValidationMessage
          : '';
      if (titleError) {
        showTitleError(titleError);
        return;
      }
    }

    // An explicit publish action creates a Library record. A regular save keeps the card briefing.
    const publish = !action && canPublishOnCreate && publishOnSubmit.current;
    if (publish && !hasRealBriefing(briefing.briefing)) {
      setBriefingInvalid(true);
      setSaveError('Enter briefing content, not only the template headings.');
      briefingRef.current?.focus();
      return;
    }
    setBriefingInvalid(false);

    submitting.current = true;

    try {
      if (!action && task && canAssign && confirmReassignment) {
        const assignee = draft.assigneeUserId || null;
        if (!(await confirmReassignment(task, assignee))) {
          setDraft((current) => ({ ...current, assigneeUserId: task.assigneeUserId ?? '' }));
          return;
        }
      }
      setPending(true);
      setSaveError('');
      if (deleting) {
        await onDelete(task.id);
      } else if (archiving) {
        await onArchive(task.id);
      } else {
        const permittedFields = {};

        if (canEditContent) {
          permittedFields.title = title;
          permittedFields.description = draft.description;
          permittedFields.type = draft.type;
          permittedFields.status = draft.status;
          permittedFields.priority = draft.priority || null;
          permittedFields.dueDate = draft.dueDate || null;
        }

        if (canAssign) {
          permittedFields.assigneeUserId = draft.assigneeUserId || null;
        }

        const currentBriefing = currentBriefingFields(briefing);
        const briefingChanged =
          (canEditContent || (creating && task?.initialBriefingGrant)) &&
          persistedBriefing.current !== undefined &&
          JSON.stringify(currentBriefing) !== JSON.stringify(persistedBriefing.current);
        const saveBriefing = publish
          ? publishBriefing
          : briefingChanged
            ? async (savedTask) => {
                const initialGrant = savedTask.initialBriefingGrant ?? task?.initialBriefingGrant;
                await saveCurrentBriefing(
                  savedTask.projectId,
                  savedTask.id,
                  currentBriefing,
                  initialGrant,
                );
                persistedBriefing.current = currentBriefing;
                return null;
              }
            : null;

        const milestoneChanges = canLinkMilestones
          ? (milestones ?? []).flatMap(({ _id, taskIds }) => {
              const wasLinked = taskIds.includes(task?.id);
              const linked = milestoneSelections[_id] ?? wasLinked;
              return linked === wasLinked ? [] : [{ id: _id, linked }];
            })
          : [];
        await onSave(
          permittedFields,
          saveBriefing,
          milestoneChanges,
          !publish && briefingChanged ? currentBriefing : undefined,
        );
      }
    } catch (issue) {
      if (!action && canEditContent && issue.message === taskTitleValidationMessage) {
        showTitleError(issue.message);
      } else {
        // Keep the failure visible inside the modal while the user corrects or retries the action.
        setSaveError(issue.message);
      }
      if (Object.keys(milestoneSelections).length) setMilestoneAttempt((value) => value + 1);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const buttonClass = taskButtonClass;
  const createButtonClass = `${buttonClass} kanban-primary kanban-filled-button whitespace-normal leading-tight`;
  const restrictedFieldClass = 'cursor-not-allowed opacity-75';
  const contentFieldClass = canEditContent
    ? 'kanban-task-field'
    : `kanban-task-field ${restrictedFieldClass}`;
  const contentTextareaClass = canEditContent
    ? 'kanban-task-textarea'
    : `kanban-task-textarea ${restrictedFieldClass}`;
  const assignmentFieldClass = canAssign
    ? 'kanban-task-field'
    : `kanban-task-field ${restrictedFieldClass}`;

  return (
    <KanbanDialog
      ref={dialogRef}
      titleId="task-modal-title"
      stopEscapePropagation
      onEscape={() => {
        if (submitting.current) return;
        if (action) cancelAction();
        else onClose();
      }}
      className="font-sans sm:p-6"
    >
      <KanbanDialogLayout>
        <header className="flex items-center justify-between gap-4">
          <h2 id="task-modal-title" className={action ? undefined : 'text-lg font-semibold'}>
            {action ? actionLabel : modalTitle}
          </h2>
          {!action && (
            <KanbanDialogClose label="Close task dialog" onClick={onClose} disabled={pending} />
          )}
        </header>
        <div className="kanban-dialog-fields">
          <form
            id={formId}
            noValidate
            onSubmit={submit}
            onKeyDown={(event) => {
              if (!prefs.allowShortcuts || !canSave || pending || action) return;
              const hasModifier = isMac
                ? event.metaKey && !event.ctrlKey
                : event.ctrlKey && !event.metaKey;
              if (hasModifier && !event.altKey && event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
            aria-busy={pending}
            className="kanban-dialog-fields"
          >
            <fieldset disabled={pending} className="min-w-0 border-0 p-0">
              {action && task ? (
                <div className="kanban-dialog-fields">
                  <p className="text-sm">
                    <strong className="break-words">{task.title}</strong>{' '}
                    {deleting
                      ? 'will be permanently deleted.'
                      : 'will be removed from the Board and Calendar.'}
                  </p>
                  <label htmlFor="task-action-confirmation" className="block text-sm">
                    Type{' '}
                    <code
                      className="break-words font-semibold"
                      style={{ color: 'var(--kanban-bug)' }}
                    >
                      {confirmationPhrase}
                    </code>{' '}
                    to confirm, then press Enter.
                    <input
                      ref={confirmationRef}
                      id="task-action-confirmation"
                      value={confirmation}
                      onChange={(event) => setConfirmation(event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      className="kanban-task-field"
                    />
                  </label>
                </div>
              ) : (
                <div className="kanban-dialog-fields">
                  {assignmentOnly && (
                    <div
                      role="status"
                      className="rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                    >
                      <p className="font-semibold">Assignment-only access</p>
                      <p className="mt-1">
                        You can change this task's assignee, but you cannot edit its other details.
                        You can edit task content when the task is assigned to you.
                      </p>
                    </div>
                  )}

                  {readOnly && (
                    <div
                      role="status"
                      className="rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                    >
                      <p className="font-semibold">Read-only access</p>
                      <p className="mt-1">
                        You can view this task, but you do not have permission to modify its
                        details.
                      </p>
                    </div>
                  )}

                  <div className="kanban-dialog-fields text-sm">
                    <div>
                      <label className="block" htmlFor="task-title">
                        Title {canEditContent && '(required)'}
                        <input
                          autoFocus={canEditContent}
                          required={canEditContent}
                          id="task-title"
                          name="title"
                          value={draft.title}
                          onChange={update}
                          readOnly={!canEditContent}
                          aria-invalid={!!error}
                          aria-describedby={error ? 'task-title-error' : undefined}
                          className={contentFieldClass}
                        />
                      </label>

                      {error && (
                        <p id="task-title-error" role="alert" className="mt-1">
                          {error}
                        </p>
                      )}
                    </div>

                    <label className="block" htmlFor="task-description">
                      Description
                      <textarea
                        id="task-description"
                        name="description"
                        rows={4}
                        value={draft.description}
                        onChange={update}
                        readOnly={!canEditContent}
                        placeholder="Describe the task"
                        className={contentTextareaClass}
                      />
                    </label>

                    <TaskBadgeChoices
                      label="Type"
                      options={taskTypes}
                      value={draft.type}
                      onChange={(type) => setDraft((current) => ({ ...current, type }))}
                      disabled={!canEditContent}
                      renderBadge={({ id }) => <TaskType type={id} />}
                    />
                    <TaskBadgeChoices
                      label="Status"
                      options={stages.map((stage) => ({
                        ...stage,
                        accent: taskStatusAccent[stage.id],
                        className: stage.id === 'in-progress' ? 'kanban-priority-low' : undefined,
                      }))}
                      value={draft.status}
                      onChange={(status) => setDraft((current) => ({ ...current, status }))}
                      disabled={!canEditContent}
                    />
                    <TaskBadgeChoices
                      label="Priority (optional)"
                      options={taskPriorities}
                      value={draft.priority}
                      onChange={(priority) =>
                        setDraft((current) => ({
                          ...current,
                          priority: current.priority === priority ? '' : priority,
                        }))
                      }
                      disabled={!canEditContent}
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <label htmlFor="task-assignee" className="min-w-0">
                        Assignee
                        <select
                          id="task-assignee"
                          name="assigneeUserId"
                          value={selectedAssignee}
                          onChange={update}
                          disabled={!canAssign}
                          className={assignmentFieldClass}
                        >
                          <option value="">Unassigned</option>
                          {eligibleAssignees.map(({ email, name }) => (
                            <option key={email} value={email}>
                              {name}
                            </option>
                          ))}
                          {showCurrentAssignee && (
                            <option value={selectedAssignee} disabled>
                              {findMemberByAssignee(team, selectedAssignee)?.name ||
                                'Previous assignee (unavailable)'}
                            </option>
                          )}
                        </select>
                      </label>

                      <label className="min-w-0" htmlFor="task-due-date">
                        Due date (optional)
                        <input
                          type="date"
                          id="task-due-date"
                          name="dueDate"
                          value={draft.dueDate}
                          onChange={update}
                          disabled={!canEditContent}
                          className={contentFieldClass}
                        />
                      </label>
                    </div>
                    <fieldset className="min-w-0" disabled={!canLinkMilestones}>
                      <legend className="mb-1 text-sm font-semibold">Milestones (optional)</legend>
                      {milestoneError ? (
                        <p role="alert" className="text-sm">
                          {milestoneError}
                        </p>
                      ) : milestones?.length ? (
                        <ul className="kanban-large-field overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] px-2">
                          {milestones.map(({ _id, title, taskIds }) => (
                            <li key={_id}>
                              <label className="flex min-h-9 items-center gap-2 px-1 py-1 text-sm">
                                <input
                                  type="checkbox"
                                  checked={milestoneSelections[_id] ?? taskIds.includes(task?.id)}
                                  onChange={(event) => {
                                    const checked = event.target.checked;
                                    setMilestoneSelections((current) => ({
                                      ...current,
                                      [_id]: checked,
                                    }));
                                  }}
                                  className="shrink-0 appearance-auto"
                                />
                                <span className="min-w-0 break-words">{title}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p role="status" className="text-sm text-[var(--text)]">
                          {milestones || !milestoneProjectId
                            ? 'No milestones in this project.'
                            : 'Loading milestones…'}
                        </p>
                      )}
                    </fieldset>

                    {task && (
                      <p className="text-xs text-[var(--text)]">
                        Created:{' '}
                        <time dateTime={task.createdDate}>{readableDate(task.createdDate)}</time>
                      </p>
                    )}
                  </div>

                  <div className="kanban-section-divider border-t pt-3">
                    <TaskPromptRecords
                      key={task?.id || 'new'}
                      projectId={task?.projectId}
                      taskId={task?.id}
                      {...briefing}
                      canEdit={canEditContent}
                      briefingRef={briefingRef}
                      briefingInvalid={briefingInvalid}
                      briefingErrorId="task-save-error"
                      onBriefingChange={(event) => {
                        setBriefingInvalid(false);
                        updateBriefing('briefing', event.target.value);
                      }}
                      onToolChange={(tool) => updateBriefing('tool', tool)}
                      onOutcomeChange={(value) => updateBriefing('outcome', value)}
                      onNoteChange={(event) => updateBriefing('note', event.target.value)}
                      onCurrentBriefing={receiveCurrentBriefing}
                      onPublish={publishExistingBriefing}
                      contextClassName={contentTextareaClass}
                    />
                  </div>
                </div>
              )}
            </fieldset>

            {saveError && (
              <p id="task-save-error" role="alert" className="text-sm">
                {saveError}
              </p>
            )}
            <p
              role="status"
              aria-live="polite"
              className="text-sm text-[var(--text)] empty:sr-only"
            >
              {pending
                ? deleting
                  ? 'Deleting task...'
                  : archiving
                    ? 'Archiving task...'
                    : 'Saving task...'
                : ''}
            </p>
          </form>
          {task?.id && task.projectId && (
            <div hidden={action !== null}>
              <TaskComments key={task.id} projectId={task.projectId} taskId={task.id} />
            </div>
          )}
        </div>
        {action ? (
          <KanbanDialogActions>
            <button type="button" className={buttonClass} onClick={cancelAction} disabled={pending}>
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              disabled={pending || confirmation !== confirmationPhrase}
              className={`kanban-primary ${buttonClass} bg-[var(--kanban-bug)] text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {deleting ? 'Delete task permanently' : actionLabel}
            </button>
          </KanbanDialogActions>
        ) : (
          <KanbanDialogActions alignStart divider={Boolean(task?.id)}>
            {task && onDelete && canDelete && (
              <button
                type="button"
                disabled={pending}
                className={buttonClass}
                data-task-action="delete"
                onClick={() => confirmAction('delete')}
              >
                Delete task
              </button>
            )}
            {canArchive && (
              <button
                type="button"
                disabled={pending}
                className={buttonClass}
                data-task-action="archive"
                onClick={() => confirmAction('archive')}
              >
                Archive task
              </button>
            )}
            {canSave && creating && (
              <div className="flex w-full min-w-0 items-center justify-between gap-2">
                {canPublishOnCreate && (
                  <button
                    type="button"
                    form={formId}
                    disabled={pending}
                    className={`${createButtonClass} min-w-0`}
                    onClick={(event) => {
                      publishOnSubmit.current = true;
                      try {
                        event.currentTarget.form?.requestSubmit();
                      } finally {
                        publishOnSubmit.current = false;
                      }
                    }}
                  >
                    Save to Prompt Library and Create Task
                  </button>
                )}
                <button
                  type="submit"
                  form={formId}
                  disabled={pending}
                  aria-keyshortcuts={prefs.allowShortcuts ? saveShortcutAria : undefined}
                  title={prefs.allowShortcuts ? `Create task (${saveShortcutLabel})` : undefined}
                  className={`${createButtonClass} ml-auto shrink-0`}
                >
                  Create task
                </button>
              </div>
            )}
            {canSave && !creating && (
              <div className="ml-auto flex items-center gap-2">
                <button type="button" disabled={pending} onClick={onClose} className={buttonClass}>
                  Cancel
                </button>
                <button
                  type="submit"
                  form={formId}
                  disabled={pending}
                  aria-keyshortcuts={prefs.allowShortcuts ? saveShortcutAria : undefined}
                  title={
                    prefs.allowShortcuts
                      ? `${assignmentOnly ? 'Save assignment' : 'Save'} (${saveShortcutLabel})`
                      : undefined
                  }
                  className={`${buttonClass} kanban-primary kanban-filled-button`}
                >
                  {assignmentOnly ? 'Save assignment' : 'Save'}
                </button>
              </div>
            )}
            {!canSave && (
              <button type="button" onClick={onClose} className={`${buttonClass} ml-auto`}>
                Done
              </button>
            )}
          </KanbanDialogActions>
        )}
      </KanbanDialogLayout>
    </KanbanDialog>
  );
}
