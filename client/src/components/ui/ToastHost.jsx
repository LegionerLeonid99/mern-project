import { useEffect, useRef, useState } from 'react';
import { TOAST_EVENT } from '../../utils/toasts.js';

// App-wide toast stack (added 2026-11-29). Listens for the `kardex:toast`
// CustomEvent dispatched by utils/toasts.js notify() and shows up to
// MAX_VISIBLE cards in the top-right corner, auto-dismissing each one.
// Visual styling matches the login page's own toast (same tokens, same
// `kardex-toast-in` entry animation from index.css, which already honours
// prefers-reduced-motion).
const MAX_VISIBLE = 4;
const DISMISS_MS = { success: 5000, info: 6000, error: 9000 };

export default function ToastHost() {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const timers = useRef(new Map());

  function dismiss(id) {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }

  useEffect(() => {
    function onToastEvent(event) {
      const { message, type = 'info' } = event.detail || {};
      if (!message) return;
      const id = nextId.current++;
      setToasts((current) =>
        [...current, { id, message: String(message), type }].slice(-MAX_VISIBLE)
      );
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), DISMISS_MS[type] ?? DISMISS_MS.info)
      );
    }

    window.addEventListener(TOAST_EVENT, onToastEvent);
    const running = timers.current;
    return () => {
      window.removeEventListener(TOAST_EVENT, onToastEvent);
      for (const timer of running.values()) clearTimeout(timer);
      running.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col items-stretch gap-2 sm:top-6 sm:right-6"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`kardex-toast-in pointer-events-auto flex items-start gap-3 rounded-lg border bg-[var(--bg)] px-4 py-3 text-sm text-[var(--text-h)] shadow-[var(--shadow)] ${
            toast.type === 'error'
              ? 'border-[var(--danger)]/50 border-l-4 border-l-[var(--danger)]'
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
            className={`mt-0.5 shrink-0 ${
              toast.type === 'error'
                ? 'text-[var(--danger)]'
                : 'text-[var(--accent)]'
            }`}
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
          <p className="m-0 flex-1 text-xs leading-relaxed font-medium text-[var(--text-h)]">
            {toast.message}
          </p>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label="Dismiss notification"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-base leading-none text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
