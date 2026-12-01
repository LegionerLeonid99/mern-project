// "New task assigned" indicator for ForYouSection.jsx's "Assigned to me"
// tab (dashboard). Browser-local, like recentViews.js/recentProjects.js:
// each device remembers, for itself, which of the signed-in user's
// currently-assigned (not done) tasks it has already acknowledged.
//
// Deliberately an ID set, not just a timestamp comparison against
// task.updatedAt — updatedAt changes on ANY edit (description, status,
// etc.), not just on being assigned, so a timestamp-only check would
// relight the badge every time someone tweaks a task's description. An ID
// set only lights up when a task you weren't already tracking shows up in
// your assigned list — i.e. it was actually (re)assigned to you, or newly
// created and assigned to you, since you last looked.
//
// "Acknowledged" means the task has actually been OPENED (clicked into on
// the board), not merely re-fetched — an earlier version of this marked
// every currently-fetched task "seen" on every single poll tick, which
// meant the "New" pill (and the dashboard's unread-count badge) cleared
// itself on the next 20s poll whether or not the task had ever actually
// been looked at. Acknowledging now only happens two ways: (1) once, the
// very first time an account is ever checked on this browser, so nothing
// that already existed before this feature shipped shows as "new"; or (2)
// one id at a time, the moment that specific task is opened — see
// markAssignedTaskOpened, called from TaskRow's click handler via
// ForYouSection.jsx.
//
// Scoped per signed-in account, not just per browser: a single shared key
// meant that switching between accounts in the same browser (as when
// testing a cross-account assignment) had one account's acknowledgment
// write clobber another's, so whichever account you switched back to
// found a baseline that didn't match any of its own task ids — every one
// of its tasks then read as permanently "new" no matter how many times it
// reloaded. Each account's email gets its own key instead.
const IDS_KEY_PREFIX = 'cm6311_assigned_task_ids_seen_v1';
const TIME_KEY_PREFIX = 'cm6311_assigned_last_checked_v1';

// localStorage keys can technically contain any string, but keeping this
// predictable (and short) is nicer than embedding a raw email verbatim —
// case-insensitive, since the same account shouldn't get two baselines
// just because the signed-in email was typed with different casing.
function scopeKey(prefix, email) {
  const scope = (email || 'anonymous').trim().toLowerCase();
  return `${prefix}:${scope}`;
}

// null means "never checked on this browser before, for this account" —
// the caller should seed a baseline (see seedAssignedTaskBaseline) rather
// than flagging every currently-assigned task as new on first visit.
export function getSeenAssignedTaskIds(email) {
  try {
    const raw = localStorage.getItem(scopeKey(IDS_KEY_PREFIX, email));
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return null;
  }
}

// First-ever-visit seed only: call this with the full current list of
// assigned-to-me (not done) task ids ONLY when getSeenAssignedTaskIds
// returned null (nothing stored yet for this account on this browser) —
// so nothing that already existed before this account was ever checked
// shows as "new" the moment it first does. Never call this on an ordinary
// poll/reload; that would re-flatten everyone's acknowledgments back to
// "whatever's currently assigned", silently clearing every pill that
// hasn't actually been opened yet.
export function seedAssignedTaskBaseline(taskIds, email) {
  try {
    localStorage.setItem(scopeKey(IDS_KEY_PREFIX, email), JSON.stringify(Array.from(new Set(taskIds))));
    localStorage.setItem(scopeKey(TIME_KEY_PREFIX, email), new Date().toISOString());
  } catch {
    // Storage unavailable (private browsing, quota, etc.) — the badge just
    // can't persist across reloads; it's noisier, never broken.
  }
}

// Acknowledges exactly one task — call this the moment it's actually
// opened (see TaskRow's onOpen, wired up in ForYouSection.jsx), not on
// every poll. Merges into whatever's already stored rather than
// overwriting it, so acknowledging one task never un-acknowledges another.
export function markAssignedTaskOpened(taskId, email) {
  try {
    const existing = getSeenAssignedTaskIds(email) ?? new Set();
    existing.add(taskId);
    localStorage.setItem(scopeKey(IDS_KEY_PREFIX, email), JSON.stringify(Array.from(existing)));
    localStorage.setItem(scopeKey(TIME_KEY_PREFIX, email), new Date().toISOString());
  } catch {
    // Storage unavailable — see above.
  }
}

export function getAssignedTasksLastChecked(email) {
  try {
    const raw = localStorage.getItem(scopeKey(TIME_KEY_PREFIX, email));
    return raw ? new Date(raw) : null;
  } catch {
    return null;
  }
}