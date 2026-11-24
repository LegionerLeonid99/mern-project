// server/utils/invitationTokens.js
// SPRINT 3 - Secure project invitation token utilities.

const crypto = require('crypto');

// SPRINT 3 - Invitations remain valid for seven days.
const INVITATION_EXPIRY_DAYS = 7;

const INVITATION_EXPIRY_MS =
  INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

// SPRINT 3 - Hash invitation tokens before storing them in MongoDB.
// The original token is never stored in the database.
function hashInvitationToken(token) {
  return crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');
}

// SPRINT 3 - Validate the format of an invitation token.
// A generated token contains 64 hexadecimal characters.
function isValidInvitationToken(token) {
  return (
    typeof token === 'string' &&
    /^[a-f0-9]{64}$/.test(token)
  );
}

// SPRINT 3 - Generate a cryptographically secure invitation.
// Returns the original token for sharing and its hash for storage.
function createInvitationToken() {
  const token = crypto.randomBytes(32).toString('hex');

  const tokenHash = hashInvitationToken(token);

  const expiresAt = new Date(
    Date.now() + INVITATION_EXPIRY_MS
  );

  return {
    token,
    tokenHash,
    expiresAt,
  };
}

// SPRINT 3 - Check whether an invitation has expired.
// Legacy invitations without an expiry date are treated as invalid.
function isInvitationExpired(expiresAt) {
  if (!expiresAt) return true;

  const expiryTime = new Date(expiresAt).getTime();

  return (
    !Number.isFinite(expiryTime) ||
    expiryTime <= Date.now()
  );
}

module.exports = {
  INVITATION_EXPIRY_DAYS,
  createInvitationToken,
  hashInvitationToken,
  isValidInvitationToken,
  isInvitationExpired,
};