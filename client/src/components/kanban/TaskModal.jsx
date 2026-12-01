import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { TaskType } from './TaskCard.jsx';
import useDialog from '../../utils/useKanbanDialog.js';
import { canonicalAssigneeEmail, CONTEXT_TEMPLATE, hasRealBriefing, memberEmail, TASK_PRIORITIES, TASK_TITLE_MAX_LENGTH } from '../../utils/kanban.js';

const taskTitleValidationMessage = `Title must be non-empty text of at most ${TASK_TITLE_MAX_LENGTH} characters.`;
import { deleteTaskComment, loadMilestones, loadTaskComments, saveCurrentBriefing, saveTaskComment, saveTaskPromptRecord } from '../../api/tasks.js';
import TaskPromptRecords from './TaskPromptRecords.jsx';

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
  return !fields.tool && !fields.outcome && !fields.note &&
    fields.briefing === CONTEXT_TEMPLATE.trim() ? null : fields;
}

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
const textareaClass = `${inputClass} kanban-large-field kanban-placeholder resize-y py-2`;
const taskButtonClass = 'kanban-button kanban-button-bordered kanban-dialog-action';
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
                style={selected ? {
                  color: accent,
                  borderColor: accent,
                  background: `color-mix(in srgb, ${accent} 12%, transparent)`,
                } : undefined}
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
  const inlineAction = 'kanban-record-action';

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
        // Lets ForYouSection's "Mentions" tab pick up a new/changed
        // @-mention without waiting for its next scheduled refresh.
        window.dispatchEvent(new Event('commentschange'));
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
                <li key={comment.id} className="kanban-record-card rounded-md border border-[var(--border)]">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                    <strong className="font-medium text-[var(--text-h)]">{comment.authorName}</strong>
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
  confirmReassignment,
  onDelete,
  onArchive,
  onClose,
  canEditContent = false,
  canAssign = false,
  canDelete = false,
  canSave = false,
  milestoneProjectId = task?.projectId,
  canLinkMilestones = false,
}) {
  const dialogRef = useDialog();
  const formId = useId();
  const submitting = useRef(false);
  const publishOnSubmit = useRef(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');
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
    dueDate: task ? task.dueDate ?? '' : initialDueDate,
  }));
  const [briefing, setBriefing] = useState(emptyBriefing);
  const [creating] = useState(() => !task);
  const persistedBriefing = useRef(task ? undefined : null);
  const receiveCurrentBriefing = useCallback((record, published = false) => {
    if (!published && persistedBriefing.current !== undefined) return;
    const value = record ? {
      briefing: record.briefing || CONTEXT_TEMPLATE,
      tool: record.tool || '',
      outcome: record.outcome || '',
      note: record.note || '',
    } : emptyBriefing;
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
      const titleError = !title ? 'Enter a task title.' :
        title.length > TASK_TITLE_MAX_LENGTH ? taskTitleValidationMessage : '';
      if (titleError) {
        showTitleError(titleError);
        return;
      }
    }

    const publish = !action && publishOnSubmit.current;
    if (publish && !hasRealBriefing(briefing.briefing)) {
      setSaveError('Enter briefing content, not only the template headings.');
      return;
    }

    submitting.current = true;

    try {
      if (!action && task && canAssign && confirmReassignment) {
        const assignee = draft.assigneeUserId || null;
        if (!await confirmReassignment(task, assignee)) {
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
        const briefingChanged = (canEditContent || (creating && task?.initialBriefingGrant)) &&
          persistedBriefing.current !== undefined &&
          JSON.stringify(currentBriefing) !== JSON.stringify(persistedBriefing.current);
        const saveBriefing = publish ? publishBriefing : briefingChanged ? async (savedTask) => {
          const initialGrant = savedTask.initialBriefingGrant ?? task?.initialBriefingGrant;
          await saveCurrentBriefing(savedTask.projectId, savedTask.id, currentBriefing, initialGrant);
          persistedBriefing.current = currentBriefing;
          return null;
        } : null;

        const milestoneChanges = canLinkMilestones ? (milestones ?? []).flatMap(({ _id, taskIds }) => {
          const wasLinked = taskIds.includes(task?.id);
          const linked = milestoneSelections[_id] ?? wasLinked;
          return linked === wasLinked ? [] : [{ id: _id, linked }];
        }) : [];
        await onSave(permittedFields, saveBriefing, milestoneChanges, !publish && briefingChanged ? currentBriefing : undefined);
      }
    } catch (issue) {
      if (!action && canEditContent && issue.message === taskTitleValidationMessage) {
        showTitleError(issue.message);
      } else {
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
                  onChange={(priority) => setDraft((current) => ({
                    ...current,
                    priority: current.priority === priority ? '' : priority,
                  }))}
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
                    <p role="alert" className="text-sm">{milestoneError}</p>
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
                                setMilestoneSelections((current) => ({ ...current, [_id]: checked }));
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
                      {milestones || !milestoneProjectId ? 'No milestones in this project.' : 'Loading milestones…'}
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

              <div className="kanban-section-divider mt-5 border-t pt-4">
                <TaskPromptRecords
                  key={task?.id || 'new'}
                  projectId={task?.projectId}
                  taskId={task?.id}
                  {...briefing}
                  canEdit={canEditContent}
                  onBriefingChange={(event) => updateBriefing('briefing', event.target.value)}
                  onToolChange={(tool) => updateBriefing('tool', tool)}
                  onOutcomeChange={(value) => updateBriefing('outcome', value)}
                  onNoteChange={(event) => updateBriefing('note', event.target.value)}
                  onCurrentBriefing={receiveCurrentBriefing}
                  onPublish={publishExistingBriefing}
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
          {canSave && creating && (
            <div className="flex w-full min-w-0 items-center justify-between gap-2">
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
          {canSave && !creating && (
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
