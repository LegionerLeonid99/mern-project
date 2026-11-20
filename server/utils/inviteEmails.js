// server/utils/inviteEmails.js
// Checks and cleans a list of email addresses to invite.
// It is a plain function (no database), so it is easy to unit test.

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

module.exports = { EMAIL_PATTERN, MAX_INVITES, cleanInviteEmails };