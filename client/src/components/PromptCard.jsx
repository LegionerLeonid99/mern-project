// client/src/components/PromptCard.jsx
// One prompt record as a card: title, AI tool, a few facts, a short preview and the buttons (Delete only when allowed).
// It only displays what it is given. The page (Prompts.jsx) does the copying and opens the popup.

import { metaParts, promptText } from '../utils/promptView';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const button = `min-h-9 rounded-md border border-[var(--border-strong)] px-3 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`;

export default function PromptCard({ prompt, showProject, onCopy, onView, onDelete }) {
  const preview = promptText(prompt);

  return (
    <article className="flex w-full flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-4">
      <header className="flex items-start justify-between gap-3">
        <h2 className="!m-0 !text-base !font-semibold break-words text-[var(--text-h)]">{prompt.title}</h2>
        <span className="shrink-0 rounded-md border border-[var(--border-strong)] px-2 py-0.5 text-xs">
          {prompt.tool || 'No tool'}
        </span>
      </header>

      <p className="m-0 text-xs text-[var(--text)]">{metaParts(prompt, { showProject }).join(' · ')}</p>

      {/* line-clamp cuts the preview after 5 lines, so every card stays about the same size */}
      <pre className="m-0 line-clamp-5 whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text-h)]">
        {preview || 'No prompt text saved.'}
      </pre>

      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => onCopy(preview, 'Prompt')} aria-label={`Copy prompt for ${prompt.title}`} className={button}>
          Copy prompt
        </button>
        <button type="button" onClick={() => onView(prompt.entryId)} aria-label={`View ${prompt.title}`} className={button}>
          View
        </button>
        {/* canDelete comes from the server (the author of the prompt or the owner of the project) */}
        {prompt.canDelete && (
          <button type="button" onClick={() => onDelete(prompt)} aria-label={`Delete ${prompt.title}`} className={`${button} text-[var(--danger)]`}>
            Delete
          </button>
        )}
      </div>
    </article>
  );
}