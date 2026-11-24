/**
 * server/routes/authRoutes.js
 * Purpose: Express router for /api/auth — handles registration, login, session restoration,
 * recent logins display, password reset (forgot/reset), OAuth provider metadata, OAuth code exchange,
 * and provider authorization/callback flows for GitHub and Cardiff GitLab.
 *
 * Fits into: Mounted at /api/auth in server/index.js (after attachUser middleware so req.user is available).
 * Endpoints: POST /register, POST /login, GET /me, GET /recent, POST /forgot-password,
 * POST /reset-password, GET /providers, POST /oauth/exchange, GET /:provider, GET /:provider/callback.
 * Works with User model (models/User.js), auth middleware (middleware/auth.js), and OAuth utilities (utils/oauth.js).
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 * Contributors:
 *   - c24059454 (2 commits)
 *   - c24059454 (2 commits)
 * Commit history:
 *   2026-11-19 c24059454: feat: add OAuth authentication support for GitHub and Cardiff GitLab
 *   2026-11-18 c24059454: feat: single-use token password reset api
 *   2026-11-18 c24059454: feat: live recent logins on login page
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 */

const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const { signToken, requireAuth } = require('../middleware/auth');
const {
  getOAuthConfig,
  createState,
  consumeState,
  createExchangeCode,
  consumeExchangeCode,
  buildAuthorizeUrl,
  buildClientRedirect,
  normalizeOAuthName,
  fetchProviderProfile,
} = require('../utils/oauth');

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

/**
 * @route POST /api/auth/register
 * @param {Object} req - Express request object
 * @param {string} req.body.name - User's display name (validated by User.checkSignupFields)
 * @param {string} req.body.email - User's email (unique, validated)
 * @param {string} req.body.password - Plaintext password (min 8 chars, validated)
 * @param {Object} res - Express response object
 * @returns {Object} 201 { ok: true, data: { user: UserPublic, token: string } }
 * @throws {400} Validation failed (name/email/password)
 * @throws {409} Email already registered (duplicate key)
 * @throws {500} Unexpected server error
 * @description Creates a new user account. Validation via User.checkSignupFields() enforces:
 *   name: 2-60 chars, email: valid format & unique, password: min 8 chars.
 *   Hashes password via user.setPassword(), sets lastLoginAt to now, saves user.
 *   Returns public user profile (id, name, email, lastLoginAt, createdAt) and a signed JWT.
 */
router.post('/register', async (req, res) => {
  const { name, email, password, remember } = req.body || {};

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

  // remember=true from the Signup tick box → token survives server restarts (30d TTL).
  res.status(201).json({ ok: true, data: { user: user.toPublic(), token: signToken(user, { remember: remember === true }) } });
});

/**
 * @route POST /api/auth/login
 * @param {Object} req - Express request object
 * @param {string} req.body.email - User's registered email (case-insensitive)
 * @param {string} req.body.password - Plaintext password
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: UserPublic, token: string } }
 * @throws {400} Missing email or password
 * @throws {401} Invalid credentials (same message for both unknown email and wrong password)
 * @throws {500} Unexpected server error
 * @description Authenticates a user. Finds user by email (case-insensitive) selecting the
 *   passwordHash field (which has select:false in schema). Verifies password via
 *   user.checkPassword(). Updates lastLoginAt to now and saves. Returns public profile
 *   and fresh JWT. Uses single error message for both unknown email and wrong password
 *   to prevent account enumeration.
 */
router.post('/login', async (req, res) => {
  const { email, password, remember } = req.body || {};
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
  // remember=true from the "stay signed in for 30 days" tick box → the token is
  // exempt from the boot-binding check and survives future server restarts.
  res.json({ ok: true, data: { user: user.toPublic(), token: signToken(user, { remember: remember === true }) } });
});

/**
 * @route GET /api/auth/me
 * @param {Object} req - Express request object (requireAuth middleware attaches req.user)
 * @param {Object} req.user - Authenticated user document (from attachUser middleware)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: { id, name, email, lastLoginAt, createdAt } } }
 * @throws {401} No valid JWT provided (handled by requireAuth middleware)
 * @throws {500} Unexpected server error
 * @description Restores the signed-in user's session. The requireAuth middleware validates
 *   the JWT from the Authorization header and attaches the user document to req.user.
 *   Returns a minimal public profile (no password hash, no reset tokens).
 */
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
// Added by c24059454 on 2026-11-18 (feat: live recent logins on login page)
/**
 * @route GET /api/auth/recent
 * @param {Object} req - Express request object
 * @param {string} [req.query.limit] - Number of users to return (1-8, default 3)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { users: UserPublic[] } }
 * @description Returns up to `limit` recently logged-in users, filtering out smoke-test accounts
 *   (emails starting with "new.tester" or "board.tester") when enough real accounts exist.
 *   Deduplicates by user name (case-insensitive). Sorted by lastLoginAt desc, then createdAt desc.
 *   Added by c24059454 on 2026-11-18 (feat: live recent logins on login page)
 * @throws {500} Unexpected server error
 */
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

/**
 * @route POST /api/auth/forgot-password
 * @param {Object} req - Express request object
 * @param {string} req.body.email - Email address to send reset link to
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { sent: true } } (unknown email)
 * @returns {Object} 200 { ok: true, data: { sent: true, resetToken: string } } (known email - dev only)
 * @description For unknown emails, returns generic success to prevent enumeration.
 *   For known users, generates a 24-byte hex token, hashes it via User.setResetToken(),
 *   saves with 1-hour expiry, and returns raw token (dev convenience; production would email it).
 *   Added by c24059454 on 2026-11-18 (feat: single-use token password reset api)
 * @throws {400} Missing or invalid email
 * @throws {500} Unexpected server error
 */
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (typeof email !== 'string' || !email.trim()) {
    throw httpError(400, 'Please enter your email address.');
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) {
    // Generic response for unknown emails to prevent enumeration.
    res.json({ ok: true, data: { sent: true } });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  user.setResetToken(rawToken);
  await user.save();
  res.json({ ok: true, data: { sent: true, resetToken: rawToken } });
});

/**
 * @route POST /api/auth/reset-password
 * @param {Object} req - Express request object
 * @param {string} req.body.token - Raw reset token from forgot-password response
 * @param {string} req.body.password - New plaintext password (min 8 chars)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: UserPublic, token: string } }
 * @description Finds user by hashed token + future expiry. Validates password length (>=8).
 *   Calls user.setPassword(), clears reset token/expiry (single-use), updates lastLoginAt,
 *   saves, and returns fresh JWT for immediate sign-in.
 *   Added by c24059454 on 2026-11-18 (feat: single-use token password reset api)
 * @throws {400} Missing token/password, password too short, or token invalid/expired/used
 * @throws {500} Unexpected server error
 */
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
  // The client's resetPassword() always stores this session as remembered (30d).
  res.json({ ok: true, data: { user: user.toPublic(), token: signToken(user, { remember: true }) } });
});

/**
 * @route GET /api/auth/providers
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { gitlab: {...}, github: {...} } }
 * @description Returns configured status, label, base URL, and callback URL for each provider.
 *   No secrets exposed. Used by client to show/hide OAuth buttons.
 *   Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
 * @throws {500} Unexpected server error
 */
router.get('/providers', (req, res) => {
  const gitlab = getOAuthConfig('gitlab');
  const github = getOAuthConfig('github');
  res.json({
    ok: true,
    data: {
      gitlab: {
        configured: gitlab.configured,
        label: gitlab.label,
        baseUrl: gitlab.baseUrl,
        callbackUrl: gitlab.redirectUri,
      },
      github: {
        configured: github.configured,
        label: github.label,
        baseUrl: github.baseUrl,
        callbackUrl: github.redirectUri,
      },
    },
  });
});

/**
 * @route POST /api/auth/oauth/exchange
 * @param {Object} req - Express request object
 * @param {string} req.body.code - Short-lived exchange code from OAuth callback redirect
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: UserPublic, token: string } }
 * @description Consumes the one-time exchange code (created in callback), returns the
 *   user public profile and a fresh JWT. Code is single-use and expires quickly.
 *   Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
 * @throws {400} Missing, expired, or already-used exchange code
 * @throws {500} Unexpected server error
 */
router.post('/oauth/exchange', (req, res) => {
  const { code } = req.body || {};
  const exchanged = consumeExchangeCode(code);
  if (!exchanged) {
    throw httpError(400, 'That sign-in link has expired. Please try again.');
  }
  res.json({ ok: true, data: { user: exchanged.user, token: exchanged.token } });
});

// GET /api/auth/:provider : start OAuth 2.0 flow with Cardiff GitLab or GitHub.
/**
 * @route GET /api/auth/:provider
 * @param {Object} req - Express request object
 * @param {string} req.params.provider - 'gitlab' or 'github'
 * @param {string} [req.query.from] - 'signup' or 'login' (default 'login'), determines post-auth redirect
 * @param {Object} res - Express response object
 * @returns {302} Redirect to provider's authorization URL
 * @description Validates provider, checks if OAuth is configured (redirects to client with error if not),
 *   creates CSRF state token, redirects to provider's authorize endpoint.
 *   Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
 * @throws {404} Unsupported provider
 * @throws {500} Unexpected server error
 */
router.get('/:provider', (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (provider !== 'gitlab' && provider !== 'github') {
    throw httpError(404, 'OAuth provider not supported.');
  }
  const returnTo = req.query.from === 'signup' ? 'signup' : 'login';
  const config = getOAuthConfig(provider);
  if (!config.configured) {
    res.redirect(
      buildClientRedirect(config.clientUrl, returnTo, {
        oauthError: `${config.label} OAuth is not configured yet. Add ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET to server/.env (callback URL: ${config.redirectUri}).`,
      })
    );
    return;
  }
  const state = createState(provider, returnTo);
  res.redirect(buildAuthorizeUrl(config, state));
});

/**
 * @route GET /api/auth/:provider/callback
 * @param {Object} req - Express request object
 * @param {string} req.params.provider - 'gitlab' or 'github'
 * @param {string} req.query.state - CSRF state token (validated against stored state)
 * @param {string} [req.query.code] - Authorization code from provider
 * @param {string} [req.query.error] - Error code from provider (user cancelled, etc.)
 * @param {string} [req.query.error_description] - Human-readable error from provider
 * @param {Object} res - Express response object
 * @returns {302} Redirect to client (login/signup/oauth page) with exchange code or error query params
 * @description Validates state, handles provider errors, exchanges code for user profile,
 *   finds/creates user by provider ID or email, links provider ID, updates lastLoginAt,
 *   creates exchange code, redirects to client with code for token exchange.
 *   Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
 * @throws {404} Unsupported provider
 * @throws {500} Provider profile fetch failed, redirect with error
 */
router.get('/:provider/callback', async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (provider !== 'gitlab' && provider !== 'github') {
    throw httpError(404, 'OAuth provider not supported.');
  }
  const config = getOAuthConfig(provider);
  const stateEntry = consumeState(req.query.state, provider);
  if (!stateEntry) {
    res.redirect(
      buildClientRedirect(config.clientUrl, 'login', {
        oauthError: 'Sign-in session expired or state mismatch. Please try again.',
      })
    );
    return;
  }

  const { returnTo } = stateEntry;
  if (req.query.error) {
    const desc = req.query.error_description || req.query.error;
    res.redirect(
      buildClientRedirect(config.clientUrl, returnTo, {
        oauthError: `${config.label} authorization was cancelled (${desc}).`,
      })
    );
    return;
  }

  if (!req.query.code || !config.configured) {
    res.redirect(
      buildClientRedirect(config.clientUrl, returnTo, {
        oauthError: `Missing authorization code from ${config.label}. Please try again.`,
      })
    );
    return;
  }

  try {
    const profile = await fetchProviderProfile(provider, config, req.query.code);
    const idField = provider === 'gitlab' ? 'gitlabId' : 'githubId';
    const email = String(profile.email).trim().toLowerCase();

    let user = await User.findOne({ $or: [{ [idField]: profile.providerId }, { email }] });
    if (user) {
      user[idField] = profile.providerId;
      user.lastLoginAt = new Date();
      await user.save();
    } else {
      user = new User({
        name: normalizeOAuthName(profile.name, email),
        email,
        [idField]: profile.providerId,
        lastLoginAt: new Date(),
      });
      await user.save();
    }

    // The client's OAuthCallback always exchanges with remember=true (localStorage),
    // so sign this token as remembered to keep the token/session tiers in sync.
    const token = signToken(user, { remember: true });
    const exchangeCode = createExchangeCode({ user: user.toPublic(), token });
    res.redirect(buildClientRedirect(config.clientUrl, 'oauth', { code: exchangeCode }));
  } catch (err) {
    res.redirect(
      buildClientRedirect(config.clientUrl, returnTo, {
        oauthError: err.message || `${config.label} sign-in failed. Please try again.`,
      })
    );
  }
});

// Error handler for everything above (Express 5 forwards async errors here).
// eslint-disable-next-line no-unused-vars
/**
 * @param {Error} err - Error thrown by route handlers (may have .status property)
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware (unused, required for error handler signature)
 * @returns {Object} err.status || 500 { ok: false, error: string }
 * @description Logs unexpected errors (no .status) to console. Returns structured error envelope.
 */
router.use((err, req, res, next) => {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({
    ok: false,
    error: err.status ? err.message : 'Something went wrong on the server.',
  });
});

module.exports = router;
