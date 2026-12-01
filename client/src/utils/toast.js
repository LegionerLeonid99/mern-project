// Shared toast/notification system, usable by any page — extracted out of
// Login.jsx, which used to own this entire UI (markup, state, auto-dismiss
// timer) just for itself. Any component calls showToast(); ToastHost.jsx
// (mounted once, in App.jsx) is what actually renders it.
//
// Implemented as a plain window CustomEvent, the same pub-sub pattern this
// app already uses for other cross-component signalling (taskschange,
// projectschange, commentschange) rather than React Context — the team
// decided against Context for state management (React's built-in state
// already covers what's needed), so this keeps a toast queue consistent
// with that rather than introducing the one exception.
let nextToastId = 1;

/**
 * Fires a toast notification. Picked up by any mounted <ToastHost /> (there
 * should only ever be one, in App.jsx) via the 'toast' window event.
 *
 * There used to be a `persist` option here, keeping a toast up until
 * dismissed instead of auto-clearing after 5s, added for the mention
 * notification. It's gone: a toast only ever lives in ToastHost's React
 * state, so a page refresh silently wiped it even while the mention it
 * represented was still unread — not what a persistent notice needs. The
 * mention notification is now MentionNotice.jsx's own aggregate "N new
 * mentions" pill, computed fresh on every mount from the same localStorage
 * "opened" tracking that drives its row's New pill (utils/mentionAlerts.js),
 * so it survives a refresh for as long as the mention stays unread —
 * independent of this toast system entirely.
 * @param {string} message
 * @param {'info'|'success'|'error'} [type]
 * @returns {number} the toast's id, in case a caller ever needs to track it
 */
export function showToast(message, type = 'info') {
  const id = nextToastId++;
  window.dispatchEvent(new CustomEvent('toast', { detail: { id, message, type } }));
  return id;
}