/**
 * client/src/utils/assignees.js
 * Pure helpers that turn database project members (from GET /api/projects,
 * each project carries members as { name, email, role }) into the assignee
 * option list used by TaskWorkspace and the Kanban views. Keeping this logic
 * here makes it unit-testable without a DOM runner:
 *   node --test client/src/utils/assignees.test.js
 */

// 1–2 uppercase letter monogram used by every avatar in the workspace
// (same rule as getInitials in Menu.jsx / Login.jsx).
export function initialsFor(name, fallback = 'UN', email = '') {
  const raw = typeof name === 'string' ? name.trim() : '';
  if (!raw) {
    const mail = typeof email === 'string' ? email.trim() : '';
    return mail ? mail.slice(0, 2).toUpperCase() : fallback;
  }
  return (
    raw
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || fallback
  );
}

/**
 * Merge every project's members into one unique assignee list.
 * De-duplicates by lower-cased email (or name when a member has no email),
 * keeps first-seen order, and skips entries with neither name nor email.
 * @param {Array<{members?: Array<{name?: string, email?: string}>}>} projects
 * @returns {Array<{ name: string, email: string, initials: string }>}
 */
export function collectProjectMembers(projects) {
  if (!Array.isArray(projects)) return [];
  const seen = new Set();
  const members = [];
  for (const project of projects) {
    for (const member of project?.members || []) {
      const name = typeof member?.name === 'string' ? member.name.trim() : '';
      const email = typeof member?.email === 'string' ? member.email.trim().toLowerCase() : '';
      const display = name || email;
      if (!display) continue;
      const dedupeKey = email || display.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      members.push({ name: display, email: email || display, initials: initialsFor(display) });
    }
  }
  return members;
}

/**
 * Pre-select the signed-in user in the assignee picker; fall back to the
 * first real member so the default is never a hardcoded demo name.
 * @param {Array<{ name: string, email: string }>} members from collectProjectMembers
 * @param {string|null} sessionEmail email of the current JWT session user
 * @returns {string} member display name ('' when there are no members)
 */
export function defaultAssigneeName(members, sessionEmail) {
  if (!Array.isArray(members) || members.length === 0) return '';
  const target = typeof sessionEmail === 'string' ? sessionEmail.trim().toLowerCase() : '';
  // Members without an email (e.g. the offline demo fallback list) must not throw.
  const match = target
    ? members.find((m) => (typeof m.email === 'string' ? m.email.toLowerCase() : '') === target)
    : null;
  const chosen = match || members[0];
  return chosen?.name || '';
}

/**
 * Normalize database User records (from GET /api/users) into deduplicated assignee options.
 * Deduplicates by lowercased email (or name/id fallback) and skips empty records.
 * @param {Array<{id?: string, _id?: string, name?: string, email?: string}>} users
 * @returns {Array<{ id: string, name: string, email: string, initials: string }>}
 */
export function collectDatabaseUsers(users) {
  if (!Array.isArray(users)) return [];
  const seen = new Set();
  const normalized = [];
  for (const user of users) {
    const rawName = typeof user?.name === 'string' ? user.name.trim() : '';
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    const rawId = user?.id || user?._id || '';
    const display = rawName || email;
    if (!display) continue;
    const dedupeKey = email || display.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push({
      id: email || String(rawId || display),
      name: display,
      email,
      initials: initialsFor(display),
    });
  }
  return normalized;
}

/**
 * Merge project members with all database users into one deduplicated assignee list.
 * Project members appear first (with display names upgraded from dbUsers when matched by
 * email), followed by any remaining DB users not yet in the project.
 * @param {Array} dbUsers - Public User records from GET /api/users
 * @param {Array} projects - Project objects with embedded members
 * @returns {Array<{ id: string, name: string, email: string, initials: string }>}
 */
export function mergeAssignees(dbUsers, projects) {
  const normalizedUsers = collectDatabaseUsers(dbUsers);
  const dbByEmail = new Map();
  for (const user of normalizedUsers) {
    if (user.email) dbByEmail.set(user.email, user);
  }

  const seen = new Set();
  const merged = [];

  for (const member of collectProjectMembers(projects)) {
    const email = typeof member.email === 'string' ? member.email.trim().toLowerCase() : '';
    const dbMatch = email ? dbByEmail.get(email) : null;
    const name = dbMatch?.name || member.name;
    const key = email || name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({
      id: email || name,
      name,
      email,
      initials: initialsFor(name),
    });
  }

  for (const user of normalizedUsers) {
    const key = user.email || user.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(user);
  }

  return merged;
}

/**
 * Convert merged assignee entries into Kanban board member objects ({ id, name, email, initials }).
 * @param {Array} assignees
 * @returns {Array<{ id: string, name: string, email: string, initials: string }>}
 */
export function toBoardMembers(assignees) {
  if (!Array.isArray(assignees)) return [];
  const members = [];
  for (const a of assignees) {
    const name = typeof a?.name === 'string' ? a.name.trim() : '';
    const email = typeof a?.email === 'string' ? a.email.trim().toLowerCase() : '';
    const id = email || (typeof a?.id === 'string' ? a.id.trim() : '') || name;
    if (!id || !name) continue;
    members.push({
      id,
      name,
      email,
      initials: a.initials || initialsFor(name),
    });
  }
  return members;
}

/**
 * Resolve an assignee value (email, id, or display name) against a normalized assignee list.
 * Matches case-insensitively on email first, then id, then display name.
 * @param {string|null|undefined} assigneeValue
 * @param {Array} assignees
 * @returns {Object|null}
 */
export function resolveAssignee(assigneeValue, assignees) {
  if (!assigneeValue || typeof assigneeValue !== 'string' || !Array.isArray(assignees)) {
    return null;
  }
  const needle = assigneeValue.trim().toLowerCase();
  if (!needle) return null;
  return (
    assignees.find((item) => item?.email && item.email.trim().toLowerCase() === needle) ||
    assignees.find((item) => item?.id && String(item.id).trim().toLowerCase() === needle) ||
    assignees.find((item) => item?.name && item.name.trim().toLowerCase() === needle) ||
    null
  );
}
