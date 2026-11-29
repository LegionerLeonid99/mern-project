import { useId, useState } from 'react';
import useDialog from '../utils/useKanbanDialog.js';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

export default function LogoutConfirmDialog({ user, onConfirm, onClose }) {
  const dialogRef = useDialog();
  const titleId = useId();
  const descId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err?.message || 'Could not log out right now. Please try again.');
      setBusy(false);
    }
  };

  const identityLabel = user?.name && user?.email
    ? `${user.name} (${user.email})`
    : user?.email || user?.name || 'your account';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50 sm:p-6"
    >
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <h2 id={titleId} className="!m-0 !text-lg !font-semibold text-[var(--text-h)]">
            Log out of KARDEX?
          </h2>
          <p id={descId} className="m-0 text-sm leading-relaxed text-[var(--text)]">
            You are signed in as <span className="font-medium text-[var(--text-h)]">{identityLabel}</span>.
            Logging out ends your active session on this browser and allows this account to sign in from
            another browser.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="m-0 rounded-sm border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-3 py-2 text-xs font-medium text-[var(--text-h)]"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onClose}
            className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-sm font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] disabled:opacity-50 ${focusRing}`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`min-h-9 rounded-md bg-[var(--danger)] px-4 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
          >
            {busy ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
