/**
 * server/utils/inviteEmails.js — invite-email parsing, validation and dedup helpers.
 * Used by the Projects feature: the "New project" dialog and POST /api/projects
 * (routes/projectRoutes.js) run every typed invite list through cleanInviteEmails()
 * before anything touches MongoDB, so bad input gets a friendly message instead of
 * a database error. Covered by unit tests in tests/inviteEmails.test.js (no DB needed).
 *
 * Original note (from the author): Checks and cleans a list of email addresses to
 * invite. It is a plain function (no database), so it is easy to unit test.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-19 (origin branch ProjectsSprint2-Gustas, commit "feat(projects): invite teammates by email and list projects by member")
 * Contributors: Gustas Jarusevicius (2) | total commits: 2
 *   (second commit same day: "test(projects): cover invite email cleaning and member role saving" — added tests/inviteEmails.test.js)
 */

// A simple email check: something@something.something, no spaces.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The most people that can be invited when a project is created.
const MAX_INVITES = 20;

// Takes the list from the request and the creator's own email.
// Returns { emails } with the cleaned list, or { error } with a message for the user.
function cleanInviteEmails(list, ownEmail) {
  // No list at all is fine: the project is just created without invites.
  if (list === undefined) return { emails: [] };

  if (!Array.isArray(list)) return { error: 'invites must be a list of email addresses.' };
  if (list.length > MAX_INVITES) return { error: `You can invite at most ${MAX_INVITES} people at once.` };

  const emails = [];
  for (const item of list) {
    const email = String(item).trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) return { error: `"${String(item).trim()}" is not a valid email address.` };

    // Skip the creator (already the owner) and anyone who is already on the list.
    if (email === ownEmail || emails.includes(email)) continue;
    emails.push(email);
  }
  return { emails };
}

// Same checks as cleanInviteEmails, but every item can also carry a role: { email, role }.
// A plain email string still works and gets defaultRole. allowedRoles is the list of roles that may be given.
// Returns { invites: [{ email, role }] }, or { error } with a message for the user.
function cleanInvites(list, ownEmail, allowedRoles, defaultRole = 'member') {
  if (list === undefined) return { invites: [] };
  if (!Array.isArray(list)) return { error: 'invites must be a list of email addresses.' };

  const isObject = (item) => item !== null && typeof item === 'object';
  const cleaned = cleanInviteEmails(list.map((item) => (isObject(item) ? item.email : item)), ownEmail);
  if (cleaned.error) return cleaned;

  // The first role given for an email wins, the same way cleanInviteEmails keeps the first copy of an email.
  const roleByEmail = new Map();
  for (const item of list) {
    const email = String(isObject(item) ? item.email : item).trim().toLowerCase();
    const role = String((isObject(item) ? item.role : undefined) ?? defaultRole).trim().toLowerCase();
    if (!allowedRoles.includes(role)) return { error: `"${role}" is not a role someone can be invited as.` };
    if (!roleByEmail.has(email)) roleByEmail.set(email, role);
  }
  return { invites: cleaned.emails.map((email) => ({ email, role: roleByEmail.get(email) })) };
}

module.exports = { EMAIL_PATTERN, MAX_INVITES, cleanInviteEmails, cleanInvites };