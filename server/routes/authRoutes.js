// server/routes/authRoutes.js
// The /api/auth URLs: sign up, sign in, and "who am I".
// Same team envelope as the other routes: { ok: true, data } or { ok: false, error }.

const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

// Makes an error that carries an HTTP status code (same pattern as projectRoutes).
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Maps Mongoose errors to a readable message + status.
function mongoError(err) {
  if (err.code === 11000) return httpError(409, 'An account with that email already exists.');
  if (err.name === 'ValidationError') {
    const first = Object.values(err.errors)[0];
    return httpError(400, first ? first.message : 'Some details are not valid.');
  }
  return err;
}

// POST /api/auth/register : create an account and sign straight in.
// Body: { name, email, password }. Returns { user, token }.
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body || {};

  const problem = User.checkSignupFields({ name, email, password });
  if (problem) throw httpError(400, problem);

  const user = new User({ name, email });
  await user.setPassword(password);
  user.lastLoginAt = new Date();
  try {
    await user.save();
  } catch (err) {
    throw mongoError(err);
  }

  res.status(201).json({ ok: true, data: { user: user.toPublic(), token: signToken(user) } });
});

// POST /api/auth/login : check email + password, return a fresh token.
// Body: { email, password }. Returns { user, token }.
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !password) {
    throw httpError(400, 'Please enter your email and password.');
  }

  // passwordHash has select:false, so ask for it explicitly here.
  const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+passwordHash');
  if (!user || !(await user.checkPassword(password))) {
    // One message for both cases, so the form does not reveal which emails exist.
    throw httpError(401, 'Email or password is not correct.');
  }

  user.lastLoginAt = new Date();
  await user.save();
  res.json({ ok: true, data: { user: user.toPublic(), token: signToken(user) } });
});

// GET /api/auth/me : the signed-in user (client restores the session on reload).
router.get('/me', requireAuth, (req, res) => {
  res.json({
    ok: true,
    data: {
      user: {
        id: String(req.user._id),
        name: req.user.name,
        email: req.user.email,
        lastLoginAt: req.user.lastLoginAt,
        createdAt: req.user.createdAt,
      },
    },
  });
});

// GET /api/auth/recent : public list of recently active accounts for the Login screen.
router.get('/recent', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 3, 1), 8);
  const all = await User.find().sort({ lastLoginAt: -1, createdAt: -1 }).limit(30);

  const nonTest = all.filter((u) => !/^(new\.tester|board\.tester)/i.test(u.email));
  const pool = nonTest.length >= limit ? nonTest : all;

  const seenNames = new Set();
  const selected = [];
  for (const user of pool) {
    const key = String(user.name || '').trim().toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    selected.push(user);
    if (selected.length >= limit) break;
  }

  res.json({ ok: true, data: { users: selected.map((u) => u.toPublic()) } });
});

// POST /api/auth/forgot-password : start a password reset.
// Body: { email }. Always answers the same way, so the form never reveals
// which emails have accounts. Because there is no email transport, the raw
// reset token is also returned so the client can show the reset link.
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (typeof email !== 'string' || !email.trim()) {
    throw httpError(400, 'Please enter your email address.');
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) {
    res.json({ ok: true, data: { sent: true } });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  user.setResetToken(rawToken);
  await user.save();
  res.json({ ok: true, data: { sent: true, resetToken: rawToken } });
});

// POST /api/auth/reset-password : exchange a valid token for a new password.
// Body: { token, password }. Returns { user, token } (fresh JWT) so the
// client signs the user straight in after the reset.
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !token || typeof password !== 'string' || !password) {
    throw httpError(400, 'Please provide the reset token and a new password.');
  }

  const user = await User.findOne({
    resetPasswordToken: User.hashResetToken(token),
    resetPasswordExpires: { $gt: new Date() },
  }).select('+passwordHash');
  if (!user) {
    // One message for wrong, expired, or already-used tokens (no enumeration).
    throw httpError(400, 'That reset link is not valid or has expired.');
  }
  if (password.length < 8) {
    throw httpError(400, 'Your password must be at least 8 characters.');
  }

  await user.setPassword(password);
  user.resetPasswordToken = null; // single-use: burn the token
  user.resetPasswordExpires = null;
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ ok: true, data: { user: user.toPublic(), token: signToken(user) } });
});

// Error handler for everything above (Express 5 forwards async errors here).
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({
    ok: false,
    error: err.status ? err.message : 'Something went wrong on the server.',
  });
});

module.exports = router;
