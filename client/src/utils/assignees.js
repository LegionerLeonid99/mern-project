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
export function initialsFor(name) {
  if (!name || typeof name !== 'string') return 'UN';
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'UN'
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
