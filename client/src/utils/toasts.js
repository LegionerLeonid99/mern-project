// Shared toast bus (added 2026-11-29 for kanban/project interaction feedback).
// Call notify(message, type) from any component; <ToastHost /> (mounted once in
// App.jsx) renders the stack. Kept event-based so pages and components never
// need props, context, or imports of the host itself.
export const TOAST_EVENT = 'kardex:toast';

export function notify(message, type = 'success') {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(
    new CustomEvent(TOAST_EVENT, {
      detail: { message: String(message), type },
    })
  );
}
