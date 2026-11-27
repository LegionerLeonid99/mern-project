import { getSession } from '../api/auth';

// Shared "recently viewed" log for ForYouSection's "Recently viewed" tab —
// a single list mixing individual tasks and projects the signed-in user has
// actually opened (not everything they *could* see), most-recently-viewed
// first. This is a VISIT log, not a change log: entries only ever say
// "Viewed X ago", never what changed, and it's per-device/per-browser
// localStorage state, same as recentProjects.js's own project visit map.
//
// Keyed by the signed-in user's email rather than one shared key — without
// that, switching accounts (or creating a new one) on the same browser
// would show the previous account's "recently viewed" rows under the new
// one, since they're otherwise indistinguishable localStorage entries.
const MAX_STORED = 20;

function storageKey() {
  const email = getSession()?.user?.email || 'guest';
  return `cm6311_recent_views:${email}`;
}

function readAll() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Records a view of a task or project.
 *
 * @param {'task'|'project'} type
 * @param {string} id - the task's or project's id.
 * @param {string} title - display title (task title, or project name).
 * @param {string} [subtitle] - for a task, its parent project's name.
 * @param {string} [projectId] - for a task, its parent project's id — lets
 *   ForYouSection's "Recently viewed" rows link straight to that task on
 *   the Kanban board (see utils/taskLinks.js) rather than a generic page.
 *
 * Re-viewing something already in the log just bumps it to the front
 * (de-duplicated by type+id) rather than adding a second row.
 */
export function recordView({ type, id, title, subtitle, projectId }) {
  if (!type || !id || !title) return;
  try {
    const rest = readAll().filter((entry) => !(entry.type === type && entry.id === id));
    const next = [
      { type, id, title, subtitle: subtitle || null, projectId: projectId || null, timestamp: Date.now() },
      ...rest,
    ].slice(0, MAX_STORED);
    localStorage.setItem(storageKey(), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('recentviewschange'));
  }
}

export function getRecentViews(limit = 4) {
  return readAll().slice(0, limit);
}