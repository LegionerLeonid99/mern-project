// client/src/components/ConfirmNameDialog.jsx
// A dialog that only lets you go ahead once you have typed an exact phrase, like the
// "Delete task" dialog on the Kanban board. Projects uses it for Archive and for Delete.
// onConfirm throws on failure, so the dialog can show the message itself.

import { useState } from 'react';
import useDialog from '../utils/useKanbanDialog.js'; // the team's hook: opens the dialog, locks the page scroll and gives the focus back

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const button = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 hover:text-[var(--accent)] ${focusRing}`;

export default function ConfirmNameDialog({ title, message, phrase, confirmLabel, danger = false, onConfirm, onClose }) {
  const dialogRef = useDialog();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (typed !== phrase || saving) return;
    setSaving(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-title"
      // Escape: the browser would only hide the dialog, so we stop that and let the page close it.
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50 sm:p-6"
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <h2 id="confirm-title">{title}</h2>
        <p>{message}</p>

        <div className="flex flex-col gap-2">
          <label htmlFor="confirm-phrase" className="leading-7">
            Type{' '}
            <code
              className={`break-words rounded border border-[var(--border-strong)] bg-[var(--bg)] px-1.5 py-0.5 font-semibold ${
                danger ? 'text-[var(--danger)]' : ''
              }`}
            >
              {phrase}
            </code>{' '}
            to confirm, then press Enter.
          </label>
          <input
            id="confirm-phrase"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
          />
        </div>

        {error && (
          <p role="alert" className="m-0 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className={button}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={typed !== phrase || saving}
            className={`min-h-9 rounded-md px-4 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${
              danger ? 'bg-[var(--danger)] text-[var(--bg)]' : 'bg-[var(--accent)] text-[var(--bg)]'
            }`}
          >
            {saving ? 'Working…' : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}