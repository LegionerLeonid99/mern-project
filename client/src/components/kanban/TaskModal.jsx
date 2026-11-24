import { useEffect, useRef, useState } from 'react';
import { TaskType } from './TaskCard.jsx';
import useDialog from '../../utils/useKanbanDialog.js';
import { CONTEXT_TEMPLATE, taskMarkdown } from '../../utils/kanban.js';

function readableDate(value) {
  if (!value) return 'Not available';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return 'Not available';

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(!dateOnly && {
      hour: '2-digit',
      minute: '2-digit',
    }),
  });
}

// SPRINT 3 - Receive role-based permissions from KanbanPage.
// Permissions default to false to prevent unrestricted editing.
export default function TaskModal({
  task,
  stages,
  team,
  initialStatus,
  onSave,
  onDelete,
  onClose,
  canEditContent = false,
  canAssign = false,
  canDelete = false,
  canSave = false,
}) {
  const dialogRef = useDialog();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [draft, setDraft] = useState(() => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    type: task?.type ?? 'feature',
    status: task?.status ?? initialStatus ?? stages[0].id,
    assigneeUserId: task?.assigneeUserId ?? '',
    dueDate: task?.dueDate ?? '',
    context: task?.context ?? (task ? '' : CONTEXT_TEMPLATE),
    contextTool: task?.contextTool ?? '',
  }));

  const [deleting, setDeleting] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const confirmationRef = useRef(null);
  const deleteButtonRef = useRef(null);

  const deletePhrase = task ? `delete ${task.title}` : '';

  // SPRINT 3 - Determine the modal's access mode.
  // Assignment-only users can change the assignee without
  // being allowed to change the task's remaining content.
  const assignmentOnly = Boolean(
    task && !canEditContent && canAssign
  );

  const readOnly = !canEditContent && !canAssign;

  // SPRINT 3 - Use the appropriate heading for each
  // permission level.
  const modalTitle = task
    ? canEditContent
      ? 'Edit Task'
      : assignmentOnly
        ? 'Assign Task'
        : 'View Task'
    : 'Add Task';

  useEffect(() => {
    if (deleting) confirmationRef.current?.focus();
  }, [deleting]);

  // SPRINT 3 - Cancel deletion if permission is removed
  // while the task modal remains open.
  useEffect(() => {
    if (!canDelete) {
      setDeleting(false);
      setConfirmation('');
    }
  }, [canDelete]);

  function cancelDelete() {
    setSaveError('');
    setDeleting(false);
    setConfirmation('');

    requestAnimationFrame(() =>
      deleteButtonRef.current?.focus()
    );
  }

  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const copyRequest = useRef(0);

  function update(event) {
    const { name, value } = event.target;

    // SPRINT 3 - Protect individual fields as well as
    // displaying them in a read-only or disabled state.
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

    if (['title', 'description', 'context'].includes(name)) {
      copyRequest.current += 1;
      setCopyStatus('');
    }
  }

  async function copyContext() {
    if (!draft.title.trim()) {
      setError('Enter a task title before copying.');
      dialogRef.current
        .querySelector('#task-title')
        ?.focus();
      return;
    }

    const request = ++copyRequest.current;
    setCopyStatus('copying');

    try {
      await navigator.clipboard.writeText(
        taskMarkdown(draft)
      );

      if (request === copyRequest.current) {
        setCopyStatus('success');
      }
    } catch {
      if (request === copyRequest.current) {
        setCopyStatus('error');
      }
    }
  }

  async function submit(event) {
    event.preventDefault();

    if (submitting.current) return;

    // SPRINT 3 - Prevent unauthorised deletion,
    // including submission through the Enter key.
    if (deleting && !canDelete) {
      setSaveError(
        'You do not have permission to delete tasks.'
      );
      return;
    }

    if (
      deleting &&
      (!task || confirmation !== deletePhrase)
    ) {
      return;
    }

    // SPRINT 3 - Prevent unauthorised task saves.
    if (!deleting && !canSave) {
      setSaveError(
        'You do not have permission to modify this task.'
      );
      return;
    }

    // SPRINT 3 - Validate the title only when the user
    // has permission to edit task content.
    if (
      !deleting &&
      canEditContent &&
      !draft.title.trim()
    ) {
      setError('Enter a task title.');
      event.currentTarget.elements.title?.focus();
      return;
    }

    submitting.current = true;
    setPending(true);
    setSaveError('');

    try {
      if (deleting) {
        await onDelete(task.id);
      } else {
        // SPRINT 3 - Build the request using only fields
        // that the current user is authorised to modify.
        const permittedFields = {};

        if (canEditContent) {
          permittedFields.title = draft.title.trim();
          permittedFields.description = draft.description;
          permittedFields.type = draft.type;
          permittedFields.status = draft.status;
          permittedFields.dueDate = draft.dueDate || null;
          permittedFields.context = draft.context;
          permittedFields.contextTool =
            draft.contextTool || null;
        }

        // SPRINT 3 - Assignment permission is independent
        // of permission to edit task content.
        if (canAssign) {
          permittedFields.assigneeUserId =
            draft.assigneeUserId || null;
        }

        await onSave(permittedFields);
      }
    } catch (issue) {
      setSaveError(issue.message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const fieldClass =
    'mt-1 min-h-11 w-full min-w-0 rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

  const buttonClass =
    'min-h-11 rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

  // SPRINT 3 - Visually distinguish restricted fields.
  const restrictedFieldClass =
    'cursor-not-allowed opacity-75';

  const contentFieldClass = canEditContent
    ? fieldClass
    : `${fieldClass} ${restrictedFieldClass}`;

  const assignmentFieldClass = canAssign
    ? fieldClass
    : `${fieldClass} ${restrictedFieldClass}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="task-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();

        if (submitting.current) return;

        if (deleting) cancelDelete();
        else onClose();
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 font-sans text-[var(--text-h)] shadow-xl backdrop:bg-black/50 sm:p-6"
    >
      <form
        noValidate
        onSubmit={submit}
        aria-busy={pending}
      >
        <fieldset
          disabled={pending}
          className="min-w-0 border-0 p-0"
        >
          {deleting && canDelete && task ? (
            <div className="space-y-4">
              <h2 id="task-modal-title">Delete task</h2>

              <p className="text-sm">
                You are deleting{' '}
                <strong className="break-words">
                  {task.title}
                </strong>
                . This cannot be undone.
              </p>

              <label
                htmlFor="delete-task-confirmation"
                className="block text-sm"
              >
                Type{' '}
                <code
                  className="break-words font-semibold"
                  style={{ color: 'var(--kanban-bug)' }}
                >
                  {deletePhrase}
                </code>{' '}
                to confirm, then press Enter.

                <input
                  ref={confirmationRef}
                  id="delete-task-confirmation"
                  value={confirmation}
                  onChange={(event) =>
                    setConfirmation(event.target.value)
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className={fieldClass}
                />
              </label>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={buttonClass}
                  onClick={cancelDelete}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    !canDelete ||
                    confirmation !== deletePhrase
                  }
                  className={`kanban-primary ${buttonClass} bg-[var(--kanban-bug)] text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  Delete task permanently
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2
                  id="task-modal-title"
                  className="text-lg font-semibold"
                >
                  {modalTitle}
                </h2>

                <button
                  type="button"
                  onClick={onClose}
                  className={buttonClass}
                >
                  Close
                </button>
              </div>

              {/* SPRINT 3 - Explain assignment-only access. */}
              {assignmentOnly && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                >
                  <p className="font-semibold">
                    Assignment-only access
                  </p>

                  <p className="mt-1">
                    You can change this task's assignee,
                    but you cannot edit its other details.
                    You can edit task content when the task
                    is assigned to you.
                  </p>
                </div>
              )}

              {/* SPRINT 3 - Explain read-only access. */}
              {readOnly && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                >
                  <p className="font-semibold">
                    Read-only access
                  </p>

                  <p className="mt-1">
                    You can view this task, but you do not
                    have permission to modify its details.
                  </p>
                </div>
              )}

              <div className="space-y-4 text-sm">
                <label
                  className="block"
                  htmlFor="task-title"
                >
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
                    aria-describedby={
                      error
                        ? 'task-title-error'
                        : undefined
                    }
                    className={contentFieldClass}
                  />
                </label>

                {error && (
                  <p
                    id="task-title-error"
                    role="alert"
                  >
                    {error}
                  </p>
                )}

                <label
                  className="block"
                  htmlFor="task-description"
                >
                  Description

                  <textarea
                    id="task-description"
                    name="description"
                    rows={3}
                    value={draft.description}
                    onChange={update}
                    readOnly={!canEditContent}
                    className={`${contentFieldClass} resize-y`}
                  />
                </label>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label htmlFor="task-type">
                    Type

                    <span className="ml-2">
                      <TaskType type={draft.type} />
                    </span>

                    <select
                      id="task-type"
                      name="type"
                      value={draft.type}
                      onChange={update}
                      disabled={!canEditContent}
                      className={contentFieldClass}
                    >
                      <option value="feature">
                        Feature
                      </option>

                      <option value="bug">
                        Bug
                      </option>
                    </select>
                  </label>

                  <label htmlFor="task-status">
                    Status

                    <select
                      id="task-status"
                      name="status"
                      value={draft.status}
                      onChange={update}
                      disabled={!canEditContent}
                      className={contentFieldClass}
                    >
                      {stages.map((stage) => (
                        <option
                          key={stage.id}
                          value={stage.id}
                        >
                          {stage.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* SPRINT 3 - Assignee has its own
                    independent permission check. */}
                <label
                  className="block"
                  htmlFor="task-assignee"
                >
                  Assignee

                  <select
                    id="task-assignee"
                    name="assigneeUserId"
                    value={draft.assigneeUserId}
                    onChange={update}
                    disabled={!canAssign}
                    className={assignmentFieldClass}
                  >
                    <option value="">
                      Unassigned
                    </option>

                    {team.map((member) => (
                      <option
                        key={member.id}
                        value={member.id}
                      >
                        {member.name}
                      </option>
                    ))}

                    {/* SPRINT 3 - Preserve visibility of
                        legacy or unavailable assignees. */}
                    {draft.assigneeUserId &&
                      !team.some(
                        (member) =>
                          String(member.id) ===
                          String(draft.assigneeUserId)
                      ) && (
                        <option
                          value={draft.assigneeUserId}
                          disabled
                        >
                          Previous assignee (unavailable)
                        </option>
                      )}
                  </select>
                </label>

                <label
                  className="block"
                  htmlFor="task-due-date"
                >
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

                <label
                  className="block"
                  htmlFor="task-context"
                >
                  Context / AI Briefing

                  <textarea
                    id="task-context"
                    name="context"
                    rows={6}
                    value={draft.context}
                    onChange={update}
                    readOnly={!canEditContent}
                    aria-describedby="task-context-help"
                    className={`${contentFieldClass} resize-y font-mono text-sm`}
                  />
                </label>

                {/* SPRINT 3 - Copying existing task
                    information remains available to
                    read-only users because it does not
                    modify the project. */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={copyContext}
                    disabled={copyStatus === 'copying'}
                    className={`${buttonClass} min-h-11 disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    Copy as Markdown
                  </button>

                  <p
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    className="text-xs leading-relaxed text-[var(--text)]"
                  >
                    {copyStatus === 'success' && 'Copied!'}

                    {copyStatus === 'copying' && 'Copying…'}

                    {copyStatus === 'error' &&
                      'Could not copy. Check clipboard permissions, then try again.'}
                  </p>
                </div>

                <p
                  id="task-context-help"
                  className="text-xs leading-relaxed text-[var(--text)]"
                >
                  Keep useful prompts, results, decisions
                  and next steps here. Copy as Markdown
                  includes the title, description and
                  context.
                </p>

                <label
                  className="block"
                  htmlFor="task-context-tool"
                >
                  AI Tool (optional)

                  <select
                    id="task-context-tool"
                    name="contextTool"
                    value={draft.contextTool}
                    onChange={update}
                    disabled={!canEditContent}
                    className={contentFieldClass}
                  >
                    <option value="">
                      None
                    </option>

                    {[
                      'Claude',
                      'ChatGPT',
                      'Cursor',
                      'Lovable',
                      'Replit',
                      'Other',
                    ].map((tool) => (
                      <option
                        key={tool}
                        value={tool}
                      >
                        {tool}
                      </option>
                    ))}
                  </select>
                </label>

                {task?.contextUpdatedAt && (
                  <p className="text-xs text-[var(--text)]">
                    Context last saved:{' '}

                    <time
                      dateTime={task.contextUpdatedAt}
                    >
                      {readableDate(
                        task.contextUpdatedAt
                      )}
                    </time>
                  </p>
                )}

                {task && (
                  <p className="text-xs text-[var(--text)]">
                    Created:{' '}

                    <time dateTime={task.createdDate}>
                      {readableDate(task.createdDate)}
                    </time>
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap justify-end gap-2">
                {/* SPRINT 3 - Only authorised users
                    can see the Delete Task button. */}
                {task && canDelete && (
                  <button
                    type="button"
                    className={`${buttonClass} mr-auto`}
                    ref={deleteButtonRef}
                    onClick={() => {
                      if (!canDelete) return;

                      setSaveError('');
                      setConfirmation('');
                      setDeleting(true);
                    }}
                  >
                    Delete task
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className={buttonClass}
                >
                  {readOnly ? 'Done' : 'Cancel'}
                </button>

                {/* SPRINT 3 - Hide the Save button
                    entirely for read-only users. */}
                {canSave && (
                  <button
                    type="submit"
                    className={`kanban-primary ${buttonClass} border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]`}
                  >
                    {!task
                      ? 'Create task'
                      : assignmentOnly
                        ? 'Save assignment'
                        : 'Save changes'}
                  </button>
                )}
              </div>
            </>
          )}
        </fieldset>

        {saveError && (
          <p
            role="alert"
            className="mt-3 text-sm"
          >
            {saveError}
          </p>
        )}

        <p
          role="status"
          aria-live="polite"
          className="mt-2 text-sm text-[var(--text)]"
        >
          {pending
            ? deleting
              ? 'Deleting task...'
              : 'Saving task...'
            : ''}
        </p>
      </form>
    </dialog>
  );
}