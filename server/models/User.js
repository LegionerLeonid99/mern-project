/**
 * server/models/User.js
 * Purpose: Mongoose User schema — defines the account document, password hashing,
 * OAuth provider IDs, password-reset token fields, and validation helpers.
 *
 * Where it fits:
 *   This is the core account model used by authRoutes.js (signup, login, forgot/reset
 *   password, OAuth callbacks), attachUser middleware, and the dashboard/project routes
 *   for membership. Key security features: bcrypt password hashing (10 rounds), reset
 *   tokens stored as SHA-256 hashes with 1-hour TTL and select:false, OAuth IDs as sparse
 *   unique fields so local accounts without them remain valid.
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 *   Contributors: c24059454 (2 commits), c24059454 (1 commit)
 *     - 2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *     - 2026-11-18 c24059454: feat: single-use token password reset api
 *     - 2026-11-19 c24059454: feat: add OAuth authentication support for GitHub and Cardiff GitLab
 */
// server/models/User.js
// The User model: describes what an account looks like in MongoDB.
// Passwords are never stored as plain text — only the bcrypt hash.
// Created by c24059454 on 2026-11-17 (branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")

const mongoose = require('mongoose');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { normalizeEmailPreferences } = require('../services/emailService');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Username (handle) shape enforced at sign-up: 3–20 chars, letters/numbers/._- only.
// The schema itself stays permissive (existing accounts may have an empty handle,
// and the My Profile route / OAuth backfill allow up to 40 chars).
const HANDLE_PATTERN = /^[A-Za-z0-9._-]+$/;

const userSchema = new mongoose.Schema(
  {
    /**
     * User's display name. Required, trimmed, 2–60 chars.
     * Shown in UI (recent logins, member lists, task assignees).
     */
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },

    // Notification center: timestamp of the last time the user opened the
    // notifications panel and marked everything read. Feed items with a
    // createdAt/invitedAt/updatedAt AFTER this are shown as unread.
    // (Derived feed — see server/routes/dashboardRoutes.js GET /notifications.)
    notificationsSeenAt: { type: Date, default: null },

    // One account per email. The unique index also blocks double sign-ups.
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_PATTERN, 'Please enter a valid email address.'],
    },

    /**
     * SPRINT 4 - Personal profile settings.
     * Stores additional profile information for the My Profile page.
     * Optional fields allow existing accounts to remain compatible.
     */

    // Personal username displayed within the workspace.
    handle: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
      match: [
        /^[A-Za-z0-9_.-]*$/,
        'Please enter a valid username.',
      ],
    },

    // Short personal introduction written by the user.
    bio: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },

    // Profile picture stored as an image data URL.
    // Excluded from normal queries to avoid loading large images
    // during authentication and unrelated workspace requests.
    // Image content and size will also be validated by the profile API.
    picture: {
      type: String,
      default: '',
      select: false,
      maxlength: 2796300,
    },

    /**
     * bcrypt hash of the user's password. select:false keeps it out of normal queries.
     * Required only for local accounts — optional when githubId is set
     * (OAuth-only accounts). The required validator is a function checking for OAuth IDs.
     */
    passwordHash: {
      type: String,
      required() {
        return !this.githubId;
      },
      select: false,
    },

    // External OAuth provider ID (sparse unique so local accounts without it stay valid).
    // Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
    githubId: { type: String, unique: true, sparse: true },
    githubAccessToken: { type: String, default: null, select: false },

    // GitHub OAuth access token for importing repositories/issues and refreshing profile data.
    githubAccessToken: { type: String, default: null, select: false },

    // Updated on every successful sign-in (shown on "Recent logins" later).
    // Updated on every successful sign-in (shown in browser-local recent logins & profile).
    lastLoginAt: { type: Date, default: null },

    /**
     * Active sign-ins, one per browser (a browser is identified by the hash of its
     * X-Browser-Id). Several browsers or devices can be signed in at once; signing in
     * again in the SAME browser replaces that browser's entry, which signs out its
     * older tabs. Kept out of normal queries and toPublic().
     */
    sessions: {
      type: [
        {
          _id: false,
          sessionId: { type: String, required: true },
          browserHash: { type: String, required: true },
          expiresAt: { type: Date, required: true },
          bootId: { type: String, default: null },
          remembered: { type: Boolean, default: false },
        },
      ],
      default: [],
      select: false,
    },

    /**
     * Password-reset token (SHA-256 hash of the single-use random token) and
     * its 1-hour expiry. select:false keeps the hash out of normal queries.
     * Added by c24059454 on 2026-11-18 (feat: single-use token password reset api)
     */
    resetPasswordToken: { type: String, select: false, default: null },
    resetPasswordExpires: { type: Date, select: false, default: null },

    /**
     * Email verification state & token (SHA-256 hash, 24-hour TTL).
     */
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false, default: null },
    emailVerificationExpires: { type: Date, select: false, default: null },
    emailVerificationSentAt: { type: Date, select: false, default: null },

    /**
     * Server-persisted email notification preferences (used by instant task/mention
     * alerts and the background due-task / pending-invitation reminder scheduler).
     */
    emailPreferences: {
      enabled: { type: Boolean, default: true },
      dueTaskReminders: { type: Boolean, default: true },
      dueReminderWindow: { type: String, enum: ['24h', '48h', '7d'], default: '24h' },
      pendingInvitationReminders: { type: Boolean, default: true },
      taskAssigned: { type: Boolean, default: true },
      mentions: { type: Boolean, default: true },
      digestFrequency: { type: String, enum: ['instant', 'daily', 'weekly', 'off'], default: 'daily' },
      lastDueDigestSentAt: { type: Date, default: null },
    },
  },
  { timestamps: true } // adds createdAt and updatedAt for us
);

// The `unique: true` on the email field above already creates a unique index.
// Do not add a second `schema.index({ email: 1 })` — Mongoose warns about it.

/**
 * Hashes a plain password and saves it on the user (10 salt rounds is standard).
 * @param {string} plainPassword - Plain-text password (min 8 chars, validated upstream)
 * @returns {Promise<void>}
 */
userSchema.methods.setPassword = async function setPassword(plainPassword) {
  if (typeof plainPassword !== 'string' || !plainPassword) {
    throw new TypeError('Password must be a non-empty string.');
  }
  this.passwordHash = await bcrypt.hash(plainPassword, 10);
};

/**
 * Checks a plain password against the saved hash.
 * @param {string} plainPassword - Plain-text password to verify
 * @returns {Promise<boolean>} True if password matches
 */
userSchema.methods.checkPassword = function checkPassword(plainPassword) {
  if (!this.passwordHash || typeof plainPassword !== 'string') return Promise.resolve(false);
  return bcrypt.compare(plainPassword, this.passwordHash);
};

/**
 * SHA-256 of a raw password-reset token (tokens are stored hashed, like passwords).
 * Static method so it can be used without a user instance.
 * @param {string} rawToken - The raw token from the reset link
 * @returns {string} Hex-encoded SHA-256 hash
 */
userSchema.statics.hashResetToken = function hashResetToken(rawToken) {
  if (typeof rawToken !== 'string' || !rawToken) {
    throw new TypeError('Reset token must be a non-empty string.');
  }
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

/**
 * Stores a fresh single-use reset token, valid for one hour.
 * Hashes the raw token via hashResetToken and sets expiry to now + 1 hour.
 * @param {string} rawToken - The raw token from the reset link
 */
userSchema.methods.setResetToken = function setResetToken(rawToken) {
  this.resetPasswordToken = User.hashResetToken(rawToken);
  this.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
};

/**
 * SHA-256 of a raw email-verification token.
 * @param {string} rawToken
 * @returns {string} Hex-encoded SHA-256 hash
 */
userSchema.statics.hashEmailToken = function hashEmailToken(rawToken) {
  if (typeof rawToken !== 'string' || !rawToken) {
    throw new TypeError('Verification token must be a non-empty string.');
  }
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

/**
 * Stores a fresh single-use email-verification token, valid for 24 hours.
 * @param {string} rawToken
 */
userSchema.methods.setEmailVerificationToken = function setEmailVerificationToken(rawToken) {
  this.emailVerificationTokenHash = User.hashEmailToken(rawToken);
  this.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  this.emailVerificationSentAt = new Date();
};

/**
 * The safe shape the client may see (no password hash, no __v).
 * Used for recent-logins list, member profiles, and auth responses.
 * @returns {Object} Public user object { id, name, email, emailVerified, lastLoginAt, createdAt }
 */
userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    handle: this.handle || '',
    emailVerified: Boolean(this.emailVerified),
    githubConnected: Boolean(this.githubId),
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

/**
 * SPRINT 4 - Personal profile response.
 * Returns the information required by the My Profile page
 * without exposing passwords, reset tokens or session details.
 * The profile API must explicitly select the picture field.
 */
userSchema.methods.toProfile = function toProfile() {
  return {
    ...this.toPublic(),
    handle: this.handle || '',
    bio: this.bio || '',
    picture: this.picture || '',
    emailPreferences: normalizeEmailPreferences(this.emailPreferences),
  };
};

/**
 * Checks password strength. Returns an error message or '' when the password is fine.
 * Enforces: ≥ 8 characters, at least one capital letter (A–Z), at least one symbol.
 * Used by sign-up and by the password-reset route so a reset cannot reintroduce a weak password.
 * @param {string} password - Candidate plaintext password
 * @returns {string} Error message or empty string
 */
userSchema.statics.checkPasswordStrength = function checkPasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Your password must be at least 8 characters.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Your password must include at least one capital letter (A-Z).';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Your password must include at least one symbol (such as ! ? or #).';
  }
  return '';
};

/**
 * Checks sign-up fields. Returns an error message or '' when everything is fine.
 * Enforces: name 2–60 chars, valid email format, username (handle) 3–20 chars
 * matching HANDLE_PATTERN, password via checkPasswordStrength.
 * @param {Object} fields - { name, email, handle, password }
 * @returns {string} Error message or empty string
 */
userSchema.statics.checkSignupFields = function checkSignupFields({ name, email, handle, password } = {}) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Your name must be between 2 and 60 characters.';
  }
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    return 'Please enter a valid email address.';
  }
  const trimmedHandle = typeof handle === 'string' ? handle.trim() : '';
  if (trimmedHandle.length < 3 || trimmedHandle.length > 20 || !HANDLE_PATTERN.test(trimmedHandle)) {
    return 'Choose a username of 3 to 20 characters using letters, numbers, dots, underscores, or hyphens.';
  }
  return User.checkPasswordStrength(password);
};

const User = mongoose.model('User', userSchema);
// Shared with the login route, which needs it to tell real emails apart from
// '@username'-style identifiers (usernames themselves never contain '@').
User.EMAIL_PATTERN = EMAIL_PATTERN;
module.exports = User;