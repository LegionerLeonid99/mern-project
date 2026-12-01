// client/src/components/ArchivedTaskCard.jsx
// One archived task as a card, in the same style as the prompt cards.
// It only displays what it is given. The page (TaskArchive.jsx) does the restoring and deleting.
// The buttons come from canRestore / canDelete, which the server works out from the person's role.

import { formatDateTime } from '../utils/formatDate';
import { taskMetaParts } from '../utils/archiveView';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const button = `min-h-9 rounded-md border border-[var(--border-strong)] px-3 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] disabled:opacity-60 ${focusRing}`;
const dangerButton = `min-h-9 rounded-md border border-[var(--border-strong)] px-3 text-[var(--danger)] hover:bg-[var(--accent-bg)] disabled:opacity-60 ${focusRing}`;

export default function ArchivedTaskCard({ task, busy, onRestore, onDelete }) {
  return (
    <article className="flex w-full flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-4">
      <header className="flex items-start justify-between gap-3">
        <h2 className="!m-0 !text-base !font-semibold break-words text-[var(--text-h)]">{task.title}</h2>
        <span className="shrink-0 rounded-md border border-[var(--border-strong)] px-2 py-0.5 text-xs">
          {task.tool || 'No tool'}
        </span>
      </header>

      <p className="m-0 text-xs text-[var(--text)]">
        {taskMetaParts(task).join(' · ')}
        {task.archivedAt && (
          <>
            {' '}· Archived <time dateTime={task.archivedAt}>{formatDateTime(task.archivedAt)}</time>
          </>
        )}
      </p>

      {/* line-clamp cuts the description after 5 lines, so every card stays about the same size */}
      <p className="m-0 line-clamp-5 whitespace-pre-wrap break-words text-xs text-[var(--text-h)]">
        {task.description || 'No description.'}
      </p>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {task.canRestore && (
          <button type="button" disabled={busy} onClick={() => onRestore(task)} aria-label={`Restore ${task.title}`} className={button}>
            Restore
          </button>
        )}
        {task.canDelete && (
          <button type="button" disabled={busy} onClick={() => onDelete(task)} aria-label={`Delete ${task.title}`} className={dangerButton}>
            Delete
          </button>
        )}
        {!task.canRestore && !task.canDelete && <span className="text-xs text-[var(--text)]">View only</span>}
      </div>
    </article>
  );
}