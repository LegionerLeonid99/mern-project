// client/src/components/PromptDialog.jsx
// The popup that shows one whole prompt record: facts, the prompt that was used, the full briefing and the note.
// It is a native <dialog> opened with the team's useDialog hook (same as the Kanban and project popups),
// so Escape, the focus and the page scroll are handled for us. It closes with Escape, Close, or a click outside.

import { useId } from 'react';
import useDialog from '../utils/useKanbanDialog.js';
import useCopy from '../utils/useCopy.js';
import { formatDateTime } from '../utils/formatDate';
import { extractPromptUsed, metaParts, promptRecordMarkdown, promptText } from '../utils/promptView';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const button = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`;
const codeBox =
  'm-0 overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text-h)]';

export default function PromptDialog({ prompt, showProject, onClose, onDelete }) {
  const dialogRef = useDialog();
  const titleId = useId();
  const [notice, copy] = useCopy();
  const promptUsed = extractPromptUsed(prompt.briefing || prompt.contextSnapshot || '');

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Escape: the browser would only hide the dialog, so we stop that and let the page close it.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dark background lands on the dialog itself (the padding is on the inner div).
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-0 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-3 flex items-start justify-between gap-4">
          <h2 id={titleId} className="break-words">{prompt.title}</h2>
          <button type="button" onClick={onClose} className={`shrink-0 ${button}`}>Close</button>
        </div>

        <p className="m-0 text-xs text-[var(--text)]">
          {prompt.tool || 'No tool'} · {metaParts(prompt, { showProject }).join(' · ')}
          {prompt.savedAt && (
            <>
              {' '}· Saved <time dateTime={prompt.savedAt}>{formatDateTime(prompt.savedAt)}</time>
            </>
          )}
        </p>

        {promptUsed && (
          <section className="mt-5">
            <h3 className="mb-1 text-sm font-semibold text-[var(--text-h)]">Prompt used</h3>
            <pre className={codeBox}>{promptUsed}</pre>
          </section>
        )}

        <section className="mt-5">
          <h3 className="mb-1 text-sm font-semibold text-[var(--text-h)]">Full briefing</h3>
          <pre className={codeBox}>{prompt.briefing || prompt.contextSnapshot || 'No briefing saved.'}</pre>
        </section>

        {prompt.note && (
          <section className="mt-5">
            <h3 className="mb-1 text-sm font-semibold text-[var(--text-h)]">Outcome note</h3>
            <p className="m-0 whitespace-pre-wrap break-words">{prompt.note}</p>
          </section>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => copy(promptText(prompt), 'Prompt')} className={button}>
            Copy prompt
          </button>
          <button type="button" onClick={() => copy(promptRecordMarkdown(prompt), 'Markdown')} className={button}>
            Copy as Markdown
          </button>
          {prompt.canDelete && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(prompt)}
              aria-label={`Delete ${prompt.title}`}
              className={`${button} text-[var(--danger)]`}
            >
              Delete
            </button>
          )}
          {/* The message is inside the popup because the page behind a modal dialog is not read out */}
          <p role="status" className={`m-0 text-xs ${notice.error ? 'text-[var(--danger)]' : 'text-[var(--text)]'}`}>
            {notice.text}
          </p>
        </div>
      </div>
    </dialog>
  );
}