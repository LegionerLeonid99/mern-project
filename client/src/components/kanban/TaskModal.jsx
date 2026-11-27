import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { TaskType } from './TaskCard.jsx';
import useDialog from '../../utils/useKanbanDialog.js';
import { canonicalAssigneeEmail, CONTEXT_TEMPLATE, hasRealBriefing, memberEmail, TASK_PRIORITIES } from '../../utils/kanban.js';
import { deleteTaskComment, loadTaskComments, saveTaskComment } from '../../api/tasks.js';
import TaskPromptRecords from './TaskPromptRecords.jsx';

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

const EMPTY_COMMENT = { text: '', mentions: [] };
const inputClass =
  'mt-1 block w-full min-w-0 rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const fieldClass = `${inputClass} kanban-field`;
const textareaClass = `${inputClass} kanban-placeholder min-h-11 resize-y py-2`;
const taskButtonClass = 'kanban-button kanban-button-bordered kanban-dialog-action';

function changeCommentText(draft, text) {
  let start = 0;
  while (start < text.length && draft.text[start] === text[start]) start += 1;
  let oldEnd = draft.text.length;
  let newEnd = text.length;
  while (oldEnd > start && newEnd > start && draft.text[oldEnd - 1] === text[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  const shift = newEnd - oldEnd;
  const mentions = draft.mentions
    .flatMap((mention) => {
      if (mention.end <= start) return [mention];
      if (mention.start >= oldEnd) {
        return [{ ...mention, start: mention.start + shift, end: mention.end + shift }];
      }
      return [];
    })
    .filter(({ end }) => !/[\p{L}\p{N}_]/u.test(text[end] ?? ''));
  return { text, mentions };
}

function CommentText({ comment }) {
  const parts = [];
  let end = 0;
  for (const mention of comment.mentions) {
    parts.push(comment.text.slice(end, mention.start));
    parts.push(
      <mark key={mention.start} className="rounded bg-[var(--accent-bg)] font-semibold text-[var(--accent)]">
        {comment.text.slice(mention.start, mention.end)}
      </mark>,
    );
    end = mention.end;
  }
  parts.push(comment.text.slice(end));
  return <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{parts}</p>;
}

function TaskComments({ projectId, taskId }) {
  const id = useId();
  const editor = useRef(null);
  const firstSuggestion = useRef(null);
  const cancelDelete = useRef(null);
  const commentAction = useRef(null);
  const composeDraft = useRef(EMPTY_COMMENT);
  const lock = useRef(false);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(EMPTY_COMMENT);
  const [cursor, setCursor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inlineAction =
    'min-h-6 text-sm font-medium text-[var(--text)] no-underline enabled:hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

  useEffect(() => {
    const controller = new AbortController();
    loadTaskComments(projectId, taskId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setData(result);
      },
      (failure) => {
        if (!controller.signal.aborted) setLoadError(failure.message);
      },
    );
    return () => controller.abort();
  }, [projectId, taskId, attempt]);

  useEffect(() => {
    if (deleting) cancelDelete.current?.focus();
  }, [deleting]);

  useEffect(() => {
    if (editing) editor.current?.focus();
  }, [editing]);

  const mentionQuery = cursor === null ? null : /(?:^|\s)@([^@\n]{0,80})$/u.exec(draft.text.slice(0, cursor));
  const suggestions = mentionQuery
    ? data.members
        .filter(({ name }) => name.toLocaleLowerCase().includes(mentionQuery[1].toLocaleLowerCase()))
        .slice(0, 8)
    : [];

  function insertMention(member) {
    const start = cursor - mentionQuery[1].length - 1;
    const mention = `@${member.name}`;
    const end = start + mention.length;
    const next = changeCommentText(
      draft,
      `${draft.text.slice(0, start)}${mention} ${draft.text.slice(cursor)}`,
    );
    setDraft({
      ...next,
      mentions: [
        ...next.mentions.filter((item) => item.end <= start || item.start >= end),
        { memberId: member.id, start, end },
      ],
    });
    setCursor(null);
    editor.current?.focus();
    requestAnimationFrame(() => editor.current?.setSelectionRange(end + 1, end + 1));
  }

  function resetEditor() {
    setDraft(editing ? composeDraft.current : EMPTY_COMMENT);
    setCursor(null);
    setEditing(null);
    setError('');
    if (editing) requestAnimationFrame(() => commentAction.current?.focus());
  }

  async function mutate(operation, apply, message) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await operation();
      apply(result);
      setNotice(message);
    } catch (failure) {
      setError(failure.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (!draft.text.trim()) {
      setError('Enter a comment.');
      editor.current?.focus();
      return;
    }
    return mutate(
      () =>
        saveTaskComment(projectId, taskId, editing, {
          text: draft.text,
          mentions: draft.mentions.map(({ memberId, start }) => ({ memberId, start })),
        }),
      (saved) => {
        setData((current) => ({
          ...current,
          comments: editing
            ? current.comments.map((item) => (item.id === saved.id ? saved : item))
            : [...current.comments, saved],
        }));
        resetEditor();
      },
      editing ? 'Comment updated.' : 'Comment posted.',
    );
  }

  const commentEditor = (
    <form onSubmit={submit} className="space-y-2">
      <textarea
        id={`${id}-text`}
        aria-label={editing ? 'Edit comment' : undefined}
        aria-labelledby={editing ? undefined : `${id}-heading`}
        ref={editor}
        rows={4}
        maxLength={5000}
        placeholder="Write a comment"
        disabled={busy || deleting !== null}
        value={draft.text}
        onChange={(event) => {
          setDraft(changeCommentText(draft, event.target.value));
          setCursor(event.target.selectionStart);
          setError('');
        }}
        onSelect={(event) => {
          const { selectionStart, selectionEnd } = event.currentTarget;
          setCursor(selectionStart === selectionEnd ? selectionStart : null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && suggestions.length) {
            event.preventDefault();
            firstSuggestion.current?.focus();
          }
          if (event.key === 'Escape' && suggestions.length) {
            event.preventDefault();
            setCursor(null);
          }
        }}
        aria-invalid={error === 'Enter a comment.' || undefined}
        aria-describedby={error && !deleting ? `${id}-hint ${id}-error` : `${id}-hint`}
        className={textareaClass}
      />
      {suggestions.length > 0 && (
        <ul aria-label="Suggested project members" className="rounded-md border border-[var(--border)]">
          {suggestions.map((member, index) => (
            <li key={member.id}>
              <button
                ref={index === 0 ? firstSuggestion : undefined}
                type="button"
                onClick={() => insertMention(member)}
                className="block min-h-9 w-full px-2 text-left hover:bg-[var(--accent-bg)]"
              >
                {member.name} <span className="text-xs text-[var(--text)]">· {member.id}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && !deleting && (
        <p id={`${id}-error`} role="alert" className="text-xs">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={editing ? inlineAction : taskButtonClass} disabled={busy || deleting !== null}>
          {editing ? 'Save' : 'Post comment'}
        </button>
        {editing && (
          <button type="button" className={inlineAction} disabled={busy} onClick={resetEditor}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );

  return (
    <section aria-labelledby={`${id}-heading`} className="kanban-section-divider mt-5 border-t pt-4 text-sm">
      <h3 id={`${id}-heading`} className="text-base font-semibold text-[var(--text-h)]">
        Comments
      </h3>
      {data && (
        <p id={`${id}-hint`} className="mb-2 mt-1 text-xs leading-relaxed text-[var(--text)]">
          Type @ to mention a project member.
        </p>
      )}
      {!data && !loadError && <p role="status">Loading comments…</p>}
      {loadError && (
        <div className="space-y-2">
          <p role="alert">{loadError}</p>
          <button
            type="button"
            className={taskButtonClass}
            onClick={() => {
              setLoadError('');
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {data && (
        <div>
          {!editing && commentEditor}
          {data.comments.length > 0 && (
            <ol className="mt-2 space-y-3">
              {data.comments.map((comment) => (
                <li key={comment.id} className="space-y-3 rounded-md border border-[var(--border)] p-3">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
                    <strong className="text-[var(--text-h)]">{comment.authorName}</strong>
                    <time dateTime={comment.createdAt} className="text-[var(--text)]">
                      {readableDate(comment.createdAt)}
                    </time>
                    {comment.editedAt && <span className="text-[var(--text)]">· edited</span>}
                  </div>
                  {editing === comment.id ? commentEditor : <CommentText comment={comment} />}
                  {comment.mine && (
                    <div className={editing === comment.id ? 'hidden' : 'flex gap-3'}>
                      <button
                        type="button"
                        className={inlineAction}
                        disabled={busy || editing !== null || deleting !== null}
                        onClick={(event) => {
                          commentAction.current = event.currentTarget;
                          composeDraft.current = draft;
                          setEditing(comment.id);
                          setDraft({ text: comment.text, mentions: comment.mentions });
                          setCursor(null);
                          setError('');
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={inlineAction}
                        disabled={busy || editing !== null || deleting !== null}
                        onClick={(event) => {
                          commentAction.current = event.currentTarget;
                          setDeleting(comment.id);
                          setCursor(null);
                          setError('');
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                  {deleting === comment.id && (
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span>Delete this comment?</span>
                        <button
                          type="button"
                          className={inlineAction}
                          disabled={busy}
                          onClick={() =>
                            mutate(
                              () => deleteTaskComment(projectId, taskId, comment.id),
                              () => {
                                setData((current) => ({
                                  ...current,
                                  comments: current.comments.filter((item) => item.id !== comment.id),
                                }));
                                setDeleting(null);
                                requestAnimationFrame(() => editor.current?.focus());
                              },
                              'Comment deleted.',
                            )
                          }
                        >
                          Delete
                        </button>
                        <button
                          ref={cancelDelete}
                          type="button"
                          className={inlineAction}
                          disabled={busy}
                          onClick={() => {
                            setDeleting(null);
                            setError('');
                            requestAnimationFrame(() => commentAction.current?.focus());
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                      {error && <p role="alert" className="mt-1 text-xs">{error}</p>}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p role="status" className="sr-only">
            {busy ? 'Saving comment…' : suggestions.length ? `${suggestions.length} member suggestions available.` : notice}
          </p>
        </div>
      )}
    </section>
  );
}

// SPRINT 3 - Receive role-based permissions from KanbanPage.
export default function TaskModal({
  task,
  stages,
  team,
  initialStatus,
  initialDueDate = '',
  onSave,
  onDelete,
  onArchive,
  onClose,
  canEditContent = false,
  canAssign = false,
  canDelete = false,
  canSave = false,
}) {
  const dialogRef = useDialog();
  const formId = useId();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [draft, setDraft] = useState(() => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    type: task?.type ?? 'feature',
    status: task?.status ?? initialStatus ?? stages[0].id,
    assigneeUserId: task?.assigneeUserId ?? '',
    priority: task?.priority ?? '',
    dueDate: task ? task.dueDate ?? '' : initialDueDate,
    context: task?.context || CONTEXT_TEMPLATE,
    contextTool: task?.contextTool ?? '',
    contextOutcome: '',
    contextNote: '',
  }));
  const [latestPromptRecord, setLatestPromptRecord] = useState(null);
  const receiveLatestRecord = useCallback((record, prefill) => {
    setLatestPromptRecord(record);
    if (!prefill) return;
    setDraft((current) => ({
      ...current,
      context: record?.briefing || CONTEXT_TEMPLATE,
      contextTool: record?.tool || '',
      contextOutcome: record?.outcome || '',
      contextNote: record?.note || '',
    }));
  }, []);

  const [requestedAction, setAction] = useState(null);
  const [confirmation, setConfirmation] = useState('');
  const confirmationRef = useRef(null);
  const canArchive = Boolean(task && task.status === 'done' && onArchive && canEditContent);
  const action =
    (requestedAction === 'delete' && !canDelete) ||
    (requestedAction === 'archive' && !canArchive)
      ? null
      : requestedAction;
  const deleting = action === 'delete';
  const archiving = action === 'archive';
  const actionLabel = deleting ? 'Delete task' : 'Archive task';
  const confirmationPhrase = action && task ? `${action} ${task.title}` : '';

  const assignmentOnly = Boolean(task && !canEditContent && canAssign);
  const readOnly = !canEditContent && !canAssign;
  const selectedAssignee = canonicalAssigneeEmail(draft.assigneeUserId, team) || draft.assigneeUserId;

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

    if (!action && canEditContent && !draft.title.trim()) {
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
      } else if (archiving) {
        await onArchive(task.id);
      } else {
        const permittedFields = {};

        if (canEditContent) {
          permittedFields.title = draft.title.trim();
          permittedFields.description = draft.description;
          permittedFields.type = draft.type;
          permittedFields.status = draft.status;
          permittedFields.priority = draft.priority || null;
          permittedFields.dueDate = draft.dueDate || null;
        }

        if (canAssign) {
          permittedFields.assigneeUserId = draft.assigneeUserId || null;
        }

        const promptRecord = hasRealBriefing(draft.context) && (
          !latestPromptRecord ||
          latestPromptRecord.briefing !== draft.context.trim() ||
          (latestPromptRecord.tool || '') !== draft.contextTool.trim() ||
          (latestPromptRecord.outcome || '') !== draft.contextOutcome ||
          (latestPromptRecord.note || '') !== draft.contextNote
        ) ? {
            briefing: draft.context.trim(),
            tool: draft.contextTool.trim() || null,
            outcome: draft.contextOutcome || null,
            note: draft.contextNote,
          } : null;

        await onSave(permittedFields, promptRecord);
      }
    } catch (issue) {
      setSaveError(issue.message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const buttonClass = taskButtonClass;
  const createButtonClass = `${buttonClass} kanban-primary kanban-filled-button whitespace-normal leading-tight`;
  const restrictedFieldClass = 'cursor-not-allowed opacity-75';
  const contentFieldClass = canEditContent ? fieldClass : `${fieldClass} ${restrictedFieldClass}`;
  const contentTextareaClass = canEditContent ? textareaClass : `${textareaClass} ${restrictedFieldClass}`;
  const assignmentFieldClass = canAssign ? fieldClass : `${fieldClass} ${restrictedFieldClass}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="task-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();

        if (submitting.current) return;
        if (action) cancelAction();
        else onClose();
      }}
      className="prototype-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-[var(--code-bg)] p-5 font-sans text-[var(--text-h)] shadow-xl backdrop:bg-black/50 sm:p-6"
    >
      <form id={formId} noValidate onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="min-w-0 border-0 p-0">
          {action && task ? (
            <div className="space-y-4">
              <h2 id="task-modal-title">{actionLabel}</h2>
              <p className="text-sm">
                <strong className="break-words">{task.title}</strong>{' '}
                {deleting
                  ? 'will be permanently deleted.'
                  : 'will be removed from the Board and Calendar.'}
              </p>
              <label htmlFor="task-action-confirmation" className="block text-sm">
                Type{' '}
                <code className="break-words font-semibold" style={{ color: 'var(--kanban-bug)' }}>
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
                  className={fieldClass}
                />
              </label>

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={buttonClass} onClick={cancelAction}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={confirmation !== confirmationPhrase}
                  className={`kanban-primary ${buttonClass} bg-[var(--kanban-bug)] text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {deleting ? 'Delete task permanently' : actionLabel}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2 id="task-modal-title" className="text-lg font-semibold">
                  {modalTitle}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close task dialog"
                  className="kanban-button kanban-button-square text-2xl leading-none text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              {assignmentOnly && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                >
                  <p className="font-semibold">Assignment-only access</p>
                  <p className="mt-1">
                    You can change this task's assignee, but you cannot edit its other details. You
                    can edit task content when the task is assigned to you.
                  </p>
                </div>
              )}

              {readOnly && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-[var(--border)] px-3 py-3 text-sm text-[var(--text)]"
                >
                  <p className="font-semibold">Read-only access</p>
                  <p className="mt-1">
                    You can view this task, but you do not have permission to modify its details.
                  </p>
                </div>
              )}

              <div className="space-y-4 text-sm">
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
                  <p id="task-title-error" role="alert">
                    {error}
                  </p>
                )}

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
                      <option value="feature">Feature</option>
                      <option value="bug">Bug</option>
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
                        <option key={stage.id} value={stage.id}>
                          {stage.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label htmlFor="task-assignee">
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
                      {team.map((member) => (
                        <option key={memberEmail(member)} value={memberEmail(member)}>
                          {member.name}
                        </option>
                      ))}
                      {draft.assigneeUserId && !canonicalAssigneeEmail(draft.assigneeUserId, team) && (
                          <option value={draft.assigneeUserId} disabled>
                            Previous assignee (unavailable)
                          </option>
                        )}
                    </select>
                  </label>

                  <label htmlFor="task-priority">
                    Priority
                    <select
                      id="task-priority"
                      name="priority"
                      value={draft.priority}
                      onChange={update}
                      disabled={!canEditContent}
                      className={contentFieldClass}
                    >
                      <option value="">No priority</option>
                      {TASK_PRIORITIES.map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block" htmlFor="task-due-date">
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

                {task && (
                  <p className="text-xs text-[var(--text)]">
                    Created:{' '}
                    <time dateTime={task.createdDate}>{readableDate(task.createdDate)}</time>
                  </p>
                )}
              </div>

              <div className="kanban-section-divider mt-5 border-t pt-4">
                <TaskPromptRecords
                  key={task?.id || 'new'}
                  projectId={task?.projectId}
                  taskId={task?.id}
                  briefing={draft.context}
                  tool={draft.contextTool}
                  outcome={draft.contextOutcome}
                  note={draft.contextNote}
                  canEdit={canEditContent}
                  onBriefingChange={(event) => setDraft((current) => ({ ...current, context: event.target.value }))}
                  onToolChange={(tool) => setDraft((current) => ({ ...current, contextTool: tool }))}
                  onOutcomeChange={(value) => setDraft((current) => ({ ...current, contextOutcome: value }))}
                  onNoteChange={(event) => setDraft((current) => ({ ...current, contextNote: event.target.value }))}
                  onLatestRecord={receiveLatestRecord}
                  contextClassName={contentTextareaClass}
                />
              </div>
            </>
          )}
        </fieldset>

        {saveError && (
          <p role="alert" className="mt-3 text-sm">
            {saveError}
          </p>
        )}
        <p role="status" aria-live="polite" className="mt-2 text-sm text-[var(--text)]">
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
      {!action && (
        <div className={`mt-5 flex flex-wrap items-center gap-2 ${task?.id ? 'kanban-section-divider border-t pt-5' : ''}`}>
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
          {canSave && !task && (
            <div className="flex w-full min-w-0 items-center justify-between gap-2">
              <button
                type="button"
                form={formId}
                disabled={pending}
                className={`${createButtonClass} min-w-0`}
                onClick={(event) => {
                  if (!hasRealBriefing(draft.context)) {
                    setSaveError('Enter briefing content, not only the template headings.');
                    return;
                  }
                  event.currentTarget.form?.requestSubmit();
                }}
              >
                Save to Prompt Library and Create Task
              </button>
              <button
                type="submit"
                form={formId}
                disabled={pending}
                className={`${createButtonClass} shrink-0`}
              >
                Create task
              </button>
            </div>
          )}
          {canSave && task && (
            <div className="ml-auto flex items-center gap-2">
              <button type="button" disabled={pending} onClick={onClose} className={buttonClass}>
                Cancel
              </button>
              <button
                type="submit"
                form={formId}
                disabled={pending}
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
        </div>
      )}
    </dialog>
  );
}
