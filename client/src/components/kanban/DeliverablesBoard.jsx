import { useEffect, useId, useRef, useState } from 'react';
import { saveDeliverableLink, removeDeliverableLink } from '../../utils/kanban.js';

const iconButton =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)]';

function ActionIcon({ kind }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'edit' ? (
        <>
          <path d="m16 3 5 5-12 12-6 1 1-6Z" />
          <path d="m14 5 5 5" />
        </>
      ) : kind === 'remove' ? (
        <>
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
        </>
      ) : kind === 'save' ? (
        <path d="m5 12 4 4L19 6" />
      ) : (
        <path d="m6 6 12 12M18 6 6 18" />
      )}
    </svg>
  );
}

// SPRINT 3 - Receive permission to edit deliverables.
// Missing permissions default to read-only access.
function DeliverableGroup({
  group,
  onSave,
  busy,
  canEdit = false,
}) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const urlRef = useRef(null);
  const editRefs = useRef({});
  const inputId = useId();

  // SPRINT 3 - Only authorised users can access
  // the link creation and editing form.
  const showEditor =
    canEdit &&
    (editingId !== null || group.links.length === 0);

  useEffect(() => {
    if (editingId !== null && canEdit) {
      urlRef.current?.focus();
    }
  }, [editingId, canEdit]);

  // SPRINT 3 - Reset editing state if the user's
  // permission is removed while viewing deliverables.
  useEffect(() => {
    if (!canEdit) {
      setEditingId(null);
      setUrl('');
      setError('');
      setFeedback('');
    }
  }, [canEdit]);

  function start(link) {
    // SPRINT 3 - Prevent unauthorised editing.
    if (!canEdit || busy || lock.current) return;

    setEditingId(link.id);
    setUrl(link.url);
    setError('');
    setFeedback('');
  }

  function cancel() {
    const previousId = editingId;

    setEditingId(null);
    setUrl('');
    setError('');

    requestAnimationFrame(() =>
      editRefs.current[previousId]?.focus()
    );
  }

  async function save(event) {
    event.preventDefault();

    // SPRINT 3 - Guard link creation and updates,
    // including submission through the Enter key.
    if (!canEdit || lock.current || busy) return;

    lock.current = true;
    setPending(true);
    setFeedback('');

    try {
      const updated = saveDeliverableLink(
        group,
        {
          id: editingId || '',
          url,
          title: '',
        },
        crypto.randomUUID(),
      );

      const saved = await onSave(updated);

      setEditingId(null);
      setUrl('');
      setError('');
      setFeedback('Link saved.');

      requestAnimationFrame(() =>
        editRefs.current[
          (saved || updated).links.find(
            (link) => link.url === url.trim()
          )?.id
        ]?.focus(),
      );
    } catch (issue) {
      setError(issue.message);

      requestAnimationFrame(() =>
        urlRef.current?.focus()
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  async function remove(link) {
    // SPRINT 3 - Only authorised users can remove
    // project deliverable links.
    if (!canEdit || lock.current || busy) return;

    if (
      !window.confirm(
        `Clear the ${group.label} link? The external resource will not be deleted.`
      )
    ) {
      return;
    }

    lock.current = true;
    setPending(true);
    setError('');
    setFeedback('');

    try {
      await onSave(
        removeDeliverableLink(group, link.id)
      );

      setEditingId(null);
      setUrl('');
      setFeedback('Link cleared.');

      requestAnimationFrame(() =>
        urlRef.current?.focus()
      );
    } catch (issue) {
      setError(issue.message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby={`deliverable-${group.id}`}
      className={`min-w-0 rounded-lg border p-4 ${
        group.links.length
          ? 'border-[var(--border)]'
          : 'border-dashed border-[var(--border)]'
      }`}
    >
      <fieldset
        disabled={busy || pending}
        className="min-w-0 border-0 p-0"
      >
        <h4
          id={`deliverable-${group.id}`}
          className="mb-3 text-sm font-semibold"
        >
          {group.label}
        </h4>

        {/* Existing extra links remain accessible; the UI only creates a link when empty. */}

        {/* SPRINT 3 - Existing links remain accessible
            to all authorised project members. */}
        {group.links.map(
          (link) =>
            (!canEdit || editingId !== link.id) && (
              <div
                key={link.id}
                className="flex min-w-0 items-center gap-1"
              >
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.url}
                  aria-label={`${group.label}: ${link.url} (opens in a new tab)`}
                  className="block min-w-0 flex-1 truncate py-2 text-sm text-[var(--accent)] underline underline-offset-4"
                >
                  {link.url}
                </a>

                {/* SPRINT 3 - Hide edit and remove
                    buttons for read-only users. */}
                {canEdit && (
                  <>
                    <button
                      ref={(node) => {
                        editRefs.current[link.id] = node;
                      }}
                      type="button"
                      title="Edit link"
                      aria-label={`Edit ${group.label} link`}
                      className={iconButton}
                      onClick={() => start(link)}
                    >
                      <ActionIcon kind="edit" />
                    </button>

                    <button
                      type="button"
                      title="Clear link"
                      aria-label={`Clear ${group.label} link`}
                      className={iconButton}
                      onClick={() => remove(link)}
                    >
                      <ActionIcon kind="remove" />
                    </button>
                  </>
                )}
              </div>
            ),
        )}

        {/* SPRINT 3 - Display an empty state instead
            of a link input for read-only users. */}
        {!canEdit && group.links.length === 0 && (
          <p className="py-2 text-sm text-[var(--text)]">
            No link has been added yet.
          </p>
        )}

        {/* SPRINT 3 - The editor is only rendered
            when the current user can edit deliverables. */}
        {showEditor && (
          <form
            onSubmit={save}
            noValidate
            className="flex min-w-0 items-center gap-1"
          >
            <label
              htmlFor={inputId}
              className="sr-only"
            >
              {group.label} URL
            </label>

            <input
              id={inputId}
              ref={urlRef}
              type="url"
              inputMode="url"
              placeholder="Paste a link..."
              value={url}
              onChange={(event) => {
                if (!canEdit) return;

                setUrl(event.target.value);
                setError('');
                setFeedback('');
              }}
              aria-invalid={!!error}
              aria-describedby={
                error
                  ? `${inputId}-error`
                  : undefined
              }
              className="min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-sm text-[var(--text-h)]"
            />

            <button
              type="submit"
              title="Save link"
              aria-label={`Save ${group.label} link`}
              className={iconButton}
            >
              <ActionIcon kind="save" />
            </button>

            {editingId !== null && (
              <button
                type="button"
                title="Cancel editing"
                aria-label={`Cancel editing ${group.label} link`}
                className={iconButton}
                onClick={cancel}
              >
                <ActionIcon kind="cancel" />
              </button>
            )}
          </form>
        )}
      </fieldset>

      <p
        role="status"
        className="text-xs text-[var(--text)]"
      >
        {pending ? 'Saving link...' : ''}
      </p>

      {error && (
        <div className="mt-2 flex items-center gap-2">
          <p
            id={`${inputId}-error`}
            role="alert"
            className="min-w-0 flex-1 text-xs leading-relaxed"
          >
            {error}
          </p>

          <button
            type="button"
            aria-label={`Dismiss ${group.label} error`}
            title="Dismiss error"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text)] hover:text-[var(--accent)]"
            onClick={() => {
              setError('');
              urlRef.current?.focus();
            }}
          >
            <ActionIcon kind="cancel" />
          </button>
        </div>
      )}

      <div role="status" aria-live="polite">
        {feedback && (
          <div className="mt-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-[var(--text)]">
              {feedback}
            </p>

            <button
              type="button"
              aria-label={`Dismiss ${group.label} message`}
              title="Dismiss message"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text)] hover:text-[var(--accent)]"
              onClick={() => {
                setFeedback('');

                requestAnimationFrame(() =>
                  (
                    urlRef.current ||
                    Object.values(
                      editRefs.current
                    ).find(Boolean)
                  )?.focus(),
                );
              }}
            >
              <ActionIcon kind="cancel" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

// SPRINT 3 - Receive the edit_project permission
// from KanbanPage through the canEdit prop.
//
// Owners and Project Managers can edit deliverables.
// Other authorised project members have read-only access.
export default function DeliverablesBoard({
  anchors,
  onSave,
  busy = false,
  canEdit = false,
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  return (
    <section
      aria-label="Final Deliverables"
      className="mb-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--code-bg)]"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide">
          Final Deliverables
        </h3>

        <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[var(--text)]">
          {anchors.map((group) => (
            <li
              key={group.id}
              className="inline-flex items-center gap-2"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--kanban-green)] ${
                  group.links.length
                    ? 'bg-[var(--kanban-green)]'
                    : ''
                }`}
              />

              {group.label}

              <span className="sr-only">
                : {group.links.length ? 'Linked' : 'Empty'}
              </span>
            </li>
          ))}
        </ul>

        {/* SPRINT 3 - Change the panel action label
            according to the user's permissions. */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() =>
            setExpanded((value) => !value)
          }
          className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-[var(--text-h)]"
        >
          {expanded
            ? 'Hide'
            : canEdit
              ? 'Edit links'
              : 'View links'}

          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className={
              expanded ? 'rotate-180' : ''
            }
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      <div
        id={panelId}
        hidden={!expanded}
        className="border-t border-[var(--border)] p-4"
      >
        {/* SPRINT 3 - Explain read-only access
            without preventing users from opening links. */}
        {!canEdit && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[var(--border)] px-4 py-3 text-sm text-[var(--text)]"
          >
            <p className="font-semibold">
              Read-only deliverables
            </p>

            <p className="mt-1">
              You can view and open project deliverable
              links. Only the project Owner or Project
              Manager can add, edit or remove links.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {anchors.map((group) => (
            <DeliverableGroup
              key={group.id}
              group={group}
              onSave={onSave}
              busy={busy}
              canEdit={canEdit}
            />
          ))}
        </div>
      </div>
    </section>
  );
}