// Task comment history and editor, including mentions and comment actions.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { deleteTaskComment, loadTaskComments, saveTaskComment } from '../../api/tasks.js';
import useKanbanLoad from '../../utils/useKanbanLoad.js';
import useKanbanSave from '../../utils/useKanbanSave.js';
import { readableDate } from './kanbanDates.js';
import { retryButtonClass, taskButtonClass } from './kanbanViewConstants.js';
import { notify } from '../../utils/toasts.js';

const EMPTY_COMMENT = { text: '', mentions: [] };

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
      <mark
        key={mention.start}
        className="rounded bg-[var(--accent-bg)] font-semibold text-[var(--accent)]"
      >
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
  const load = useCallback(
    (signal) => loadTaskComments(projectId, taskId, signal),
    [projectId, taskId],
  );
  const { data, message: loadError, updateData, retry } = useKanbanLoad(load);
  const [draft, setDraft] = useState(EMPTY_COMMENT);
  const [cursor, setCursor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { busy, error, setError, run } = useKanbanSave();
  const [notice, setNotice] = useState('');
  const inlineAction = 'kanban-record-action';

  useEffect(() => {
    if (deleting) cancelDelete.current?.focus();
  }, [deleting]);

  useEffect(() => {
    if (editing) editor.current?.focus();
  }, [editing]);

  const mentionQuery =
    cursor === null ? null : /(?:^|\s)@([^@\n]{0,80})$/u.exec(draft.text.slice(0, cursor));
  const suggestions = mentionQuery
    ? data.members
        .filter(({ name }) =>
          name.toLocaleLowerCase().includes(mentionQuery[1].toLocaleLowerCase()),
        )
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

  function mutate(operation, apply, message) {
    return run(async () => {
      setNotice('');
      const result = await operation();
      apply(result);
      setNotice(message);
      if (message) notify(message);
    });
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
        updateData((current) => ({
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
        className="kanban-task-textarea"
      />
      {suggestions.length > 0 && (
        <ul
          aria-label="Suggested project members"
          className="rounded-md border border-[var(--border)]"
        >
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
        <button
          type="submit"
          className={editing ? inlineAction : taskButtonClass}
          disabled={busy || deleting !== null}
        >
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
    <section
      aria-labelledby={`${id}-heading`}
      className="kanban-section-divider border-t pt-3 text-sm"
    >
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
            className={retryButtonClass}
            onClick={() => retry({ keepData: true })}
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
                <li
                  key={comment.id}
                  className="kanban-record-card rounded-md border border-[var(--border)]"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                    <strong className="font-medium text-[var(--text-h)]">
                      {comment.authorName}
                    </strong>
                    <time dateTime={comment.createdAt} className="text-[var(--text)]">
                      {readableDate(comment.createdAt)}
                    </time>
                    {comment.editedAt && <span className="text-[var(--text)]">· edited</span>}
                  </div>
                  {editing === comment.id ? commentEditor : <CommentText comment={comment} />}
                  {(comment.mine || comment.canDelete) && (
                    <div className={editing === comment.id ? 'hidden' : 'flex gap-3'}>
                      {comment.mine && (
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
                      )}
                      {comment.canDelete && (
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
                      )}
                    </div>
                  )}
                  {comment.canDelete && deleting === comment.id && (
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
                                updateData((current) => ({
                                  ...current,
                                  comments: current.comments.filter(
                                    (item) => item.id !== comment.id,
                                  ),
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
                      {error && (
                        <p role="alert" className="mt-1 text-xs">
                          {error}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p role="status" className="sr-only">
            {busy
              ? 'Saving comment…'
              : suggestions.length
                ? `${suggestions.length} member suggestions available.`
                : notice}
          </p>
        </div>
      )}
    </section>
  );
}

export default TaskComments;
