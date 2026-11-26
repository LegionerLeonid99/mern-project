import { useEffect, useId, useRef, useState } from 'react';
import { TaskType } from './TaskCard.jsx';
import useDialog from '../../utils/useKanbanDialog.js';
import { canonicalAssigneeEmail, CONTEXT_TEMPLATE, memberEmail, TASK_PRIORITIES } from '../../utils/kanban.js';
import { deleteTaskComment, loadTaskComments, saveTaskComment } from '../../api/tasks.js';
import TaskPromptRecords from './TaskPromptRecords.jsx';
import { PENDING_OPEN_COMMENT_KEY } from '../../utils/taskLinks.js';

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
const fieldClass =
  'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const textareaClass = `${fieldClass} resize-y`;
const taskButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border)] px-4 py-2 text-center text-sm font-medium enabled:hover:bg-[var(--accent-bg)] enabled:hover:text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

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
  // Set when this task was opened from a dashboard "Mentions" row for one
  // particular comment (see utils/taskLinks.js) — scrolls to and briefly
  // highlights that comment once it's loaded, then clears itself.
  const [highlightedCommentId, setHighlightedCommentId] = useState(null);
  const buttonClass =
    'min-h-9 rounded-md border border-[var(--border-strong)] p-2 text-xs font-semibold enabled:hover:bg-[var(--accent-bg)] enabled:hover:text-[var(--accent)] disabled:opacity-50';
  const inlineAction =
    'min-h-6 text-sm font-medium text-[var(--text)] enabled:hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50';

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
    if (!data) return;
    let pendingCommentId;
    try {
      pendingCommentId = sessionStorage.getItem(PENDING_OPEN_COMMENT_KEY);
    } catch {
      pendingCommentId = null;
    }
    if (!pendingCommentId || !data.comments.some((comment) => comment.id === pendingCommentId)) return;
    try {
      sessionStorage.removeItem(PENDING_OPEN_COMMENT_KEY);
    } catch {
      // ignore storage errors — the comment still gets scrolled to and highlighted
    }
    // Deferred a tick so the highlight/scroll happen after this effect's own
    // commit rather than synchronously inside it (react-hooks/set-state-in-effect).
    const showTimer = setTimeout(() => {
      setHighlightedCommentId(pendingCommentId);
      document.getElementById(`${id}-comment-${pendingCommentId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
    const hideTimer = setTimeout(() => setHighlightedCommentId(null), 2500);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [data, id]);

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
    setDraft(EMPTY_COMMENT);
    setCursor(null);
    setEditing(null);
    setError('');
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
        // Lets ForYouSection's "Mentions" tab pick up a new/changed
        // @-mention without waiting for its next scheduled refresh.
        window.dispatchEvent(new Event('commentschange'));
      },
      editing ? 'Comment updated.' : 'Comment posted.',
    );
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-5 border-t border-[var(--border)] pt-4 text-sm">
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
            className={buttonClass}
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
        <div className="flex flex-col">
          {data.comments.length > 0 && (
            <ol className="order-2 mt-2 space-y-3">
              {data.comments.map((comment) => (
                <li
                  key={comment.id}
                  id={`${id}-comment-${comment.id}`}
                  className={`space-y-3 rounded-md border p-3 transition-colors ${
                    comment.id === highlightedCommentId
                      ? 'border-[var(--accent)] bg-[var(--accent-bg)]'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
                    <strong className="text-[var(--text-h)]">{comment.authorName}</strong>
                    <time dateTime={comment.createdAt} className="text-[var(--text)]">
                      {readableDate(comment.createdAt)}
                    </time>
                    {comment.editedAt && <span className="text-[var(--text)]">· edited</span>}
                  </div>
                  <CommentText comment={comment} />
                  {comment.mine && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={inlineAction}
                        disabled={busy || editing !== null || deleting !== null}
                        onClick={() => {
                          setEditing(comment.id);
                          setDraft({ text: comment.text, mentions: comment.mentions });
                          setError('');
                          editor.current?.focus();
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={inlineAction}
                        disabled={busy || editing !== null || deleting !== null}
                        onClick={() => {
                          setDeleting(comment.id);
                          setError('');
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                  {deleting === comment.id && (
                    <div className="space-y-2">
                      <p>Delete this comment permanently?</p>
                      {error && (
                        <p role="alert" className="text-xs">
                          {error}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          ref={cancelDelete}
                          type="button"
                          className={buttonClass}
                          disabled={busy}
                          onClick={() => {
                            setDeleting(null);
                            setError('');
                            editor.current?.focus();
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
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
                          Delete comment
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
          <form onSubmit={submit} className="order-1 space-y-2">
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
            <div className="flex flex-wrap gap-2">
              {editing && (
                <button type="button" className={taskButtonClass} disabled={busy} onClick={resetEditor}>
                  Cancel edit
                </button>
              )}
              <button type="submit" className={taskButtonClass} disabled={busy || deleting !== null}>
                {editing ? 'Save comment' : 'Post comment'}
              </button>
            </div>
            <p role="status" className="sr-only">
              {busy
                ? 'Saving comment…'
                : suggestions.length
                  ? `${suggestions.length} member suggestions available.`
                  : notice}
            </p>
          </form>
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
    context: task?.context ?? (task ? '' : CONTEXT_TEMPLATE),
    contextTool: task?.contextTool ?? '',
  }));

  const [requestedAction, setAction] = useState(null);
  const [confirmation, setConfirmation] = useState('');
  const confirmationRef = useRef(null);
  const action =
    (requestedAction === 'delete' && !canDelete) ||
    (requestedAction === 'archive' && !canEditContent)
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
    if (nextAction === 'archive' && !canEditContent) return;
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
    if (archiving && !canEditContent) {
      setSaveError('You do not have permission to archive tasks.');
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
          permittedFields.context = draft.context;
          permittedFields.contextTool = draft.contextTool || null;
        }

        if (canAssign) {
          permittedFields.assigneeUserId = draft.assigneeUserId || null;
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

  const buttonClass = taskButtonClass;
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
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md text-2xl leading-none text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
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

              <div className="mt-5 border-t border-[var(--border)] pt-4">
                {task?.id && task.projectId ? (
                <TaskPromptRecords
                  key={task.id}
                  projectId={task.projectId}
                  taskId={task.id}
                  contextSnapshot={draft.context}
                  tool={draft.contextTool}
                  contextUpdatedAt={task.contextUpdatedAt}
                  canEditContext={canEditContent}
                  onContextChange={update}
                  contextClassName={contentTextareaClass}
                  canEditTool={canEditContent}
                  onToolChange={update}
                />
              ) : (
                <section
                  aria-labelledby="new-task-prompts-title"
                  className="space-y-3 text-sm"
                >
                  <h3 id="new-task-prompts-title" className="text-base font-semibold text-[var(--text-h)]">
                    AI prompt record
                  </h3>
                  <label className="block" htmlFor="task-context">
                    Context / AI Briefing
                    <span className="mt-1 block text-xs leading-relaxed text-[var(--text)]">
                      The background for this prompt. It is saved with the prompt, and kept on the task for next time.
                    </span>
                    <textarea
                      id="task-context"
                      name="context"
                      rows={4}
                      value={draft.context}
                      onChange={update}
                      readOnly={!canEditContent}
                      placeholder="Add context or an AI briefing"
                      className={contentTextareaClass}
                    />
                  </label>
                  <label className="block" htmlFor="task-context-tool">
                    AI Tool (optional)
                    <select
                      id="task-context-tool"
                      name="contextTool"
                      value={draft.contextTool}
                      onChange={update}
                      disabled={!canEditContent}
                      className={contentFieldClass}
                    >
                      <option value="">None</option>
                      {['Claude', 'ChatGPT', 'Cursor', 'Lovable', 'Replit', 'Other'].map((tool) => (
                        <option key={tool} value={tool}>{tool}</option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-[var(--text)]">Save the task first to add prompts.</p>
                </section>
              )}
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
        <div className="mt-5 flex flex-wrap items-center gap-2">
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
          {task && onArchive && canEditContent && (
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
          {canSave ? (
            <button
              type="submit"
              form={formId}
              disabled={pending}
              className={`${buttonClass} kanban-primary kanban-filled-button ml-auto`}
            >
              {!task ? 'Create task' : assignmentOnly ? 'Save assignment' : 'Save'}
            </button>
          ) : (
            <button type="button" onClick={onClose} className={`${buttonClass} ml-auto`}>
              Done
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}