// server/models/User.js
// The User model: describes what an account looks like in MongoDB.
// Passwords are never stored as plain text — only the bcrypt hash.

const mongoose = require('mongoose');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },

    // One account per email. The unique index also blocks double sign-ups.
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_PATTERN, 'Please enter a valid email address.'],
    },

    // bcrypt hash. select: false keeps it out of normal queries (safer for APIs).
    // Optional for accounts authenticated via OAuth (Cardiff GitLab / GitHub).
    passwordHash: {
      type: String,
      required() {
        return !this.gitlabId && !this.githubId;
      },
      select: false,
    },

    // External OAuth provider IDs (sparse unique so local accounts without them stay valid).
    gitlabId: { type: String, unique: true, sparse: true },
    githubId: { type: String, unique: true, sparse: true },

    // Updated on every successful sign-in (shown on "Recent logins" later).
    lastLoginAt: { type: Date, default: null },

    // Password-reset token (SHA-256 hash of the single-use random token) and
    // its 1-hour expiry. select: false keeps the hash out of normal queries.
    resetPasswordToken: { type: String, select: false, default: null },
    resetPasswordExpires: { type: Date, default: null },
  },
  { timestamps: true } // adds createdAt and updatedAt for us
);

// The `unique: true` on the email field above already creates a unique index.
// Do not add a second `schema.index({ email: 1 })` — Mongoose warns about it.

// Hashes a plain password and saves it on the user (10 salt rounds is standard).
userSchema.methods.setPassword = async function setPassword(plainPassword) {
  this.passwordHash = await bcrypt.hash(plainPassword, 10);
};

// Checks a plain password against the saved hash.
userSchema.methods.checkPassword = function checkPassword(plainPassword) {
  if (!this.passwordHash || typeof plainPassword !== 'string') return Promise.resolve(false);
  return bcrypt.compare(plainPassword, this.passwordHash);
};

// SHA-256 of a raw password-reset token (tokens are stored hashed, like passwords).
userSchema.statics.hashResetToken = function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

// Stores a fresh single-use reset token, valid for one hour.
userSchema.methods.setResetToken = function setResetToken(rawToken) {
  this.resetPasswordToken = User.hashResetToken(rawToken);
  this.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
};

// The safe shape the client may see (no password hash, no __v).
userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

// Checks sign-up fields. Returns an error message or '' when everything is fine.
userSchema.statics.checkSignupFields = function checkSignupFields({ name, email, password }) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    return 'Your name must be between 2 and 60 characters.';
  }
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    return 'Please enter a valid email address.';
  }
  if (typeof password !== 'string' || password.length < 8) {
    return 'Your password must be at least 8 characters.';
  }
  return '';
};

const User = mongoose.model('User', userSchema);
module.exports = User;
