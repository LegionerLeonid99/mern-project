import { useEffect, useState } from 'react';

/**
 * One queued toast's markup + its own independent 5-second auto-dismiss
 * timer. Split out so each toast in the stack times out on its own schedule
 * (arrival order, not a shared clock) rather than all toasts racing to
 * dismiss together.
 */
function Toast({ toast, onDismiss }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), 5000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDismiss is stable (functional setState, see ToastHost); re-running this per toast.id is what we want
  }, [toast.id]);

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
      className={`kardex-toast-in flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 rounded-lg border bg-[var(--bg)] px-4 py-3 text-sm text-[var(--text-h)] shadow-[var(--shadow)] ${
        toast.type === 'error'
          ? 'border-[#b42318]/50 border-l-4 border-l-[#b42318]'
          : 'border-[var(--accent-border)] border-l-4 border-l-[var(--accent)]'
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        width={18}
        height={18}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`mt-0.5 shrink-0 ${toast.type === 'error' ? 'text-[var(--danger)]' : 'text-[var(--accent)]'}`}
      >
        {toast.type === 'error' ? (
          <>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="m9 12 2 2 4-4" />
          </>
        )}
      </svg>
      <p className="m-0 flex-1 text-xs leading-relaxed font-medium text-[var(--text-h)]">{toast.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-base leading-none text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        ×
      </button>
    </div>
  );
}

/**
 * Renders pop-in toast notifications (errors, success, info) fired from
 * anywhere via utils/toast.js's showToast(). Mounted exactly once, near the
 * app root in App.jsx, so every page shares one toast system instead of each
 * page implementing its own — this is the component Login.jsx's toast UI was
 * extracted out of (same markup, same accessible aria-live wiring, same
 * 5-second auto-dismiss).
 *
 * Queues toasts rather than the single-toast-replaces-the-last behaviour this
 * started with: now that more than one independent source can fire a toast
 * (Login.jsx's own call sites, and presumably more down the line —
 * invitations, etc.), two arriving close together must both actually be seen
 * rather than the second silently clobbering the first mid-read. Each queued
 * toast stacks downward from the top-right corner and dismisses on its own
 * 5-second timer, independent of the others.
 *
 * This used to also render a `persist: true` variant that stayed up until
 * dismissed, for the mention notification — removed, since a toast only
 * ever lives in this component's React state, which a page refresh wipes
 * even while the thing it represented (an unread mention) still is. The
 * mention notification is its own always-rendered, persistently-backed
 * component now — see MentionNotice.jsx — not a toast.
 */
export default function ToastHost() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const onToast = (event) => setToasts((prev) => [...prev, event.detail]);
    window.addEventListener('toast', onToast);
    return () => window.removeEventListener('toast', onToast);
  }, []);

  const dismiss = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 sm:top-6 sm:right-6">
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onDismiss={dismiss} />
      ))}
    </div>
  );
}