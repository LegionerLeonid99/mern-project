/**
 * server/routes/authRoutes.js
 * Purpose: Express router for /api/auth — handles registration, login, logout, session
 * restoration, password reset (forgot/reset), OAuth provider metadata, OAuth code exchange,
 * and provider authorization/callback flows for GitHub and Cardiff GitLab.
 *
 * Fits into: Mounted at /api/auth in server/index.js (after attachUser middleware so req.user is available).
 * Endpoints: POST /register, POST /login, POST /logout, GET /me, POST /forgot-password,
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
const httpError = require('../utils/httpError');
const { requireDbReady } = require('../middleware/dbReady');
const { isSmtpConfigured } = require('../utils/mailer');
const emailService = require('../services/emailService');
const {
  requireAuth,
  SESSION_SELECT,
  BOOT_ID,
  hashBrowserId,
  readBrowserId,
  canBrowserStartSession,
  bindUserSession,
  clearUserSession,
} = require('../middleware/auth');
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

const OTHER_BROWSER_ERROR =
  'This account is already signed in on another browser. Please log out from that browser first.';

function requireBrowserIdIfOrigin(req) {
  const browserId = readBrowserId(req);
  if (req.headers?.origin && !browserId) {
    throw httpError(400, 'Missing browser session identifier.');
  }
  return browserId;
}

// Escapes user text for use inside a RegExp (username matching must be exact).
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sessionLockFilter(browserHash, now = new Date()) {
  const orClauses = [
    { activeSessionId: null },
    { activeSessionExpiresAt: { $lte: now } },
    { activeSessionRemembered: { $ne: true }, activeSessionBootId: { $ne: BOOT_ID } },
  ];
  if (browserHash) {
    orClauses.push({ activeSessionBrowserHash: browserHash });
  }
  return { $or: orClauses };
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
 * @param {string} req.body.handle - Username (3-20 chars, letters/numbers/._- , case-insensitively unique)
 * @param {string} req.body.password - Plaintext password (min 8 chars, one capital, one symbol)
 * @param {Object} res - Express response object
 * @returns {Object} 201 { ok: true, data: { user: UserPublic, token: string } }
 * @throws {400} Validation failed (name/email/handle/password)
 * @throws {409} Email already registered (duplicate key) or username already taken
 * @throws {500} Unexpected server error
 * @description Creates a new user account. Validation via User.checkSignupFields() enforces:
 *   name: 2-60 chars, email: valid format & unique, handle: 3-20 chars unique
 *   (checked case-insensitively before insert), password: strength rules.
 *   Hashes password via user.setPassword(), sets lastLoginAt to now, saves user.
 *   Returns public user profile (id, name, email, handle, lastLoginAt, createdAt) and a signed JWT.
 */
router.post('/register', requireDbReady, async (req, res) => {
  const { name, email, handle, password, remember } = req.body || {};
  const browserId = requireBrowserIdIfOrigin(req);

  // Accept usernames typed social-style with a leading '@' ("@lola"): the '@'
  // is decoration, stripped before validation and never stored in the handle.
  const cleanHandle =
    typeof handle === 'string' ? handle.trim().replace(/^@+/, '') : handle;
  const problem = User.checkSignupFields({ name, email, handle: cleanHandle, password });
  if (problem) throw httpError(400, problem);

  const trimmedHandle = cleanHandle.trim();
  const takenHandle = await User.findOne({
    handle: new RegExp(`^${escapeRegExp(trimmedHandle)}$`, 'i'),
  });
  if (takenHandle) {
    throw httpError(409, 'That username is already taken. Please choose another one.');
  }

  const user = new User({ name, email, handle: trimmedHandle });
  await user.setPassword(password);
  user.lastLoginAt = new Date();
  const rawVerifyToken = crypto.randomBytes(24).toString('hex');
  user.setEmailVerificationToken(rawVerifyToken);

  const requireVerification = process.env.REQUIRE_EMAIL_VERIFICATION === 'true';
  const session = requireVerification
    ? null
    : bindUserSession(user, {
        remember: remember === true,
        browserId,
      });
  try {
    await user.save();
  } catch (err) {
    throw mongoError(err);
  }

  emailService.sendVerificationEmail(user, rawVerifyToken).catch((err) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Verification email error:', err.message);
    }
  });

  const devVerifyToken =
    process.env.NODE_ENV !== 'production' && !isSmtpConfigured()
      ? { verifyToken: rawVerifyToken }
      : {};

  if (requireVerification) {
    return res.status(201).json({
      ok: true,
      data: {
        user: user.toPublic(),
        verificationRequired: true,
        verificationEmailSent: true,
        ...devVerifyToken,
      },
    });
  }

  // remember=true from the Signup tick box → token survives server restarts (30d TTL).
  res.status(201).json({
    ok: true,
    data: {
      user: user.toPublic(),
      token: session.token,
      verificationEmailSent: true,
      ...devVerifyToken,
    },
  });
});

/**
 * @route POST /api/auth/login
 * @param {Object} req - Express request object
 * @param {string} req.body.email - User's registered email OR username/handle (case-insensitive)
 * @param {string} req.body.password - Plaintext password
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: UserPublic, token: string } }
 * @throws {400} Missing email or password
 * @throws {401} Invalid credentials (same message for both unknown account and wrong password)
 * @throws {409} Account is already signed in on another browser
 * @throws {500} Unexpected server error
 * @description Authenticates a user. The email field accepts an email address or a username:
 *   values containing "@" are looked up as emails, everything else as handles (case-insensitive).
 *   Finds the user selecting the passwordHash and activeSession fields. Verifies password via
 *   user.checkPassword(), checks single-browser exclusivity via canBrowserStartSession(), binds
 *   the session to the requesting browser, updates lastLoginAt, and returns public profile and fresh JWT.
 */
router.post('/login', requireDbReady, async (req, res) => {
  const { email, password, remember } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    throw httpError(400, 'Please enter your email or username, and your password.');
  }
  const browserId = requireBrowserIdIfOrigin(req);

  // passwordHash and activeSession* have select:false, so ask for them explicitly here.
  // Only real emails are email-shaped (local part, domain, dot). Users often
  // type their username social-style with a leading '@' ("@lola"), so an
  // identifier that is not email-shaped is a username lookup, with any
  // leading '@' treated as decoration and stripped.
  const identifier = String(email).trim();
  const username = identifier.startsWith('@') ? identifier.slice(1) : identifier;
  const lookup = User.EMAIL_PATTERN.test(identifier)
    ? { email: identifier.toLowerCase() }
    : { handle: new RegExp(`^${escapeRegExp(username)}$`, 'i') };
  const user = await User.findOne(lookup).select(
    `+passwordHash ${SESSION_SELECT}`
  );
  if (!user || !(await user.checkPassword(password))) {
    // One message for both cases, so the form does not reveal which accounts exist.
    throw httpError(401, 'Email or password is not correct.');
  }

  if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !user.emailVerified) {
    throw httpError(403, 'Please verify your email address before signing in.');
  }

  const now = new Date();
  if (!canBrowserStartSession(user, browserId, { now })) {
    throw httpError(409, OTHER_BROWSER_ERROR);
  }

  const { token } = bindUserSession(user, { remember: remember === true, browserId, now });
  const browserHash = hashBrowserId(browserId);
  const updatedUser = await User.findOneAndUpdate(
    { _id: user._id, ...sessionLockFilter(browserHash, now) },
    {
      $set: {
        activeSessionId: user.activeSessionId,
        activeSessionBrowserHash: user.activeSessionBrowserHash,
        activeSessionExpiresAt: user.activeSessionExpiresAt,
        activeSessionBootId: user.activeSessionBootId,
        activeSessionRemembered: user.activeSessionRemembered,
        lastLoginAt: now,
      },
    },
    { returnDocument: 'after' }
  );
  if (!updatedUser) {
    throw httpError(409, OTHER_BROWSER_ERROR);
  }
  // remember=true from the "stay signed in for 30 days" tick box → the token is
  // exempt from the boot-binding check and survives future server restarts.
  res.json({ ok: true, data: { user: updatedUser.toPublic(), token } });
});

/**
 * @route POST /api/auth/logout
 * @description Revokes the signed-in user's active browser session so the account
 *   can be signed in from another browser.
 */
router.post('/logout', requireAuth, requireDbReady, async (req, res) => {
  const user = await User.findById(req.user._id).select(SESSION_SELECT);
  if (user) {
    clearUserSession(user);
    await user.save();
  }
  res.json({ ok: true, data: { loggedOut: true } });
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
      user: User.prototype.toPublic.call(req.user),
    },
  });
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
router.post('/forgot-password', requireDbReady, async (req, res) => {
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
  const mailResult = await emailService.sendPasswordResetEmail(user, rawToken);
  const data = { sent: true };
  if (process.env.NODE_ENV !== 'production') {
    data.emailSent = Boolean(mailResult?.sent);
    data.devFallback = !isSmtpConfigured();
    data.resetToken = rawToken;
  }
  res.json({ ok: true, data });
});

/**
 * @route POST /api/auth/verify-email
 * @description Verifies an account's email address using a single-use 24h token.
 */
router.post('/verify-email', requireDbReady, async (req, res) => {
  const { token } = req.body || {};
  if (typeof token !== 'string' || !token.trim()) {
    throw httpError(400, 'Please provide the verification token.');
  }

  const hashedToken = User.hashEmailToken(token.trim());
  const updatedUser = await User.findOneAndUpdate(
    {
      emailVerificationTokenHash: hashedToken,
      emailVerificationExpires: { $gt: new Date() },
    },
    {
      $set: {
        emailVerified: true,
        emailVerificationTokenHash: null,
        emailVerificationExpires: null,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updatedUser) {
    throw httpError(400, 'That verification link is not valid or has expired.');
  }

  res.json({ ok: true, data: { user: updatedUser.toPublic(), verified: true } });
});

/**
 * @route POST /api/auth/resend-verification
 * @description Resends the email verification link with a 10-second cooldown.
 */
router.post('/resend-verification', requireDbReady, async (req, res) => {
  const { email } = req.body || {};
  let user = null;
  if (req.user?._id) {
    user = await User.findById(req.user._id).select('+emailVerificationSentAt');
  } else if (typeof email === 'string' && email.trim()) {
    user = await User.findOne({ email: email.trim().toLowerCase() }).select('+emailVerificationSentAt');
  } else {
    throw httpError(400, 'Please enter your email address.');
  }

  if (!user) {
    return res.json({ ok: true, data: { sent: true } });
  }
  if (user.emailVerified) {
    return res.json({ ok: true, data: { alreadyVerified: true } });
  }

  const RESEND_COOLDOWN_MS = 10_000;
  const lastSentMs = user.emailVerificationSentAt ? new Date(user.emailVerificationSentAt).getTime() : 0;
  const elapsedMs = Date.now() - lastSentMs;
  if (lastSentMs && elapsedMs < RESEND_COOLDOWN_MS) {
    const remainingSec = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000));
    throw httpError(
      429,
      `Please wait ${remainingSec} second${remainingSec === 1 ? '' : 's'} before requesting another verification email.`,
    );
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  user.setEmailVerificationToken(rawToken);
  await user.save();

  const mailResult = await emailService.sendVerificationEmail(user, rawToken);
  const data = {
    sent: true,
    emailSent: Boolean(mailResult?.sent),
    devFallback: !isSmtpConfigured(),
  };
  if (process.env.NODE_ENV !== 'production' && !isSmtpConfigured()) {
    data.verifyToken = rawToken;
  }
  res.json({ ok: true, data });
});

/**
 * @route POST /api/auth/reset-password
 * @param {Object} req - Express request object
 * @param {string} req.body.token - Raw reset token from forgot-password response
 * @param {string} req.body.password - New plaintext password (strength rules via User.checkPasswordStrength)
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { user: UserPublic, reset: true } }
 * @description Finds user by hashed token + future expiry. Validates password strength.
 *   Calls user.setPassword(), clears reset token/expiry (single-use), and REVOKES any active
 *   browser session for the account instead of signing this browser in. The client must send
 *   the user back to the login page and sign in with the new password (no auto-login after reset).
 *   Added by c24059454 on 2026-11-18 (feat: single-use token password reset api);
 *   session revocation instead of auto-login added 2026-11-29 (session-management fix).
 * @throws {400} Missing token/password, weak password, or token invalid/expired/used
 * @throws {409} Account is already signed in on another browser
 * @throws {500} Unexpected server error
 */
router.post('/reset-password', requireDbReady, async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !token || typeof password !== 'string' || !password) {
    throw httpError(400, 'Please provide the reset token and a new password.');
  }
  const strengthProblem = User.checkPasswordStrength(password);
  if (strengthProblem) {
    throw httpError(400, strengthProblem);
  }
  const browserId = requireBrowserIdIfOrigin(req);

  const now = new Date();
  const hashedToken = User.hashResetToken(token);
  const user = await User.findOne({
    resetPasswordToken: hashedToken,
    resetPasswordExpires: { $gt: now },
  }).select(`+passwordHash ${SESSION_SELECT}`);
  if (!user) {
    // One message for wrong, expired, or already-used tokens (no enumeration).
    throw httpError(400, 'That reset link is not valid or has expired.');
  }
  if (!canBrowserStartSession(user, browserId, { now })) {
    throw httpError(409, OTHER_BROWSER_ERROR);
  }

  await user.setPassword(password);
  const updatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: now },
    },
    {
      $set: {
        passwordHash: user.passwordHash,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        // Revoke any active browser session (including a remembered 30-day one) so the
        // password reset cannot leave a stale token that auto-signs the user back in.
        activeSessionId: null,
        activeSessionBrowserHash: null,
        activeSessionExpiresAt: null,
        activeSessionBootId: null,
        activeSessionRemembered: false,
      },
    },
    { returnDocument: 'after' }
  );
  if (!updatedUser) {
    throw httpError(400, 'That reset link is not valid or has expired.');
  }
  emailService
    .sendSecurityAlertEmail({
      to: updatedUser.email,
      name: updatedUser.name,
      eventTitle: 'Password changed',
      detail:
        'Your KARDEX password was just reset and all active browser sessions were signed out. If you did not do this, reset your password immediately.',
    })
    .catch(() => {});
  // No token here on purpose: the client clears any stored session and sends the
  // user to the login page to sign in with the new password (no auto-login after reset).
  res.json({ ok: true, data: { user: updatedUser.toPublic(), reset: true } });
});

/**
 * @route GET /api/auth/providers
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} 200 { ok: true, data: { github: {...} } }
 * @description Returns configured status, label, base URL, and callback URL for each provider.
 *   No secrets exposed. Used by client to show/hide OAuth buttons.
 *   Added by c24059454 on 2026-11-19 (feat: add OAuth authentication support for GitHub and Cardiff GitLab)
 * @throws {500} Unexpected server error
 */
router.get('/providers', (req, res) => {
  const github = getOAuthConfig('github');
  res.json({
    ok: true,
    data: {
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
router.post('/oauth/exchange', requireDbReady, async (req, res) => {
  const browserId = requireBrowserIdIfOrigin(req);
  const { code } = req.body || {};
  const exchanged = consumeExchangeCode(code);
  if (!exchanged || !exchanged.userId) {
    throw httpError(400, 'That sign-in link has expired. Please try again.');
  }

  const user = await User.findById(exchanged.userId).select(SESSION_SELECT);
  if (!user) {
    throw httpError(400, 'That sign-in link has expired. Please try again.');
  }
  const now = new Date();
  if (!canBrowserStartSession(user, browserId, { now })) {
    throw httpError(409, OTHER_BROWSER_ERROR);
  }
  const { token } = bindUserSession(user, { remember: true, browserId, now });
  const browserHash = hashBrowserId(browserId);
  const updatedUser = await User.findOneAndUpdate(
    { _id: user._id, ...sessionLockFilter(browserHash, now) },
    {
      $set: {
        activeSessionId: user.activeSessionId,
        activeSessionBrowserHash: user.activeSessionBrowserHash,
        activeSessionExpiresAt: user.activeSessionExpiresAt,
        activeSessionBootId: user.activeSessionBootId,
        activeSessionRemembered: user.activeSessionRemembered,
        lastLoginAt: now,
      },
    },
    { returnDocument: 'after' }
  );
  if (!updatedUser) {
    throw httpError(409, OTHER_BROWSER_ERROR);
  }
  res.json({ ok: true, data: { user: updatedUser.toPublic(), token } });
});

// GET /api/auth/:provider : start OAuth 2.0 flow with GitHub.
/**
 * @route GET /api/auth/:provider
 * @param {Object} req - Express request object
 * @param {string} req.params.provider - 'github'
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
  if (provider !== 'github') {
    throw httpError(404, 'OAuth provider not supported.');
  }
  const returnTo = req.query.from === 'signup' ? 'signup' : 'login';
  const config = getOAuthConfig(provider);
  if (!config.configured) {
    const oauthError =
      process.env.NODE_ENV === 'production'
        ? `${config.label} OAuth is not available right now.`
        : `${config.label} OAuth is not configured yet. Add ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET to server/.env (callback URL: ${config.redirectUri}).`;
    res.redirect(
      buildClientRedirect(config.clientUrl, returnTo, {
        oauthError,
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
router.get('/:provider/callback', requireDbReady, async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (provider !== 'github') {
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
    const idField = 'githubId';
    const email = String(profile.email).trim().toLowerCase();

    let user = await User.findOne({ [idField]: profile.providerId }).select('+picture +githubAccessToken');
    if (!user) {
      const existingByEmail = await User.findOne({ email });
      if (existingByEmail) {
        throw new Error('An account with this email already exists. Please sign in with your password instead.');
      }
      user = new User({
        name: normalizeOAuthName(profile.name, email),
        email,
        emailVerified: true,
        handle: profile.username || '',
        picture: profile.avatarUrl || '',
        [idField]: profile.providerId,
        githubAccessToken: profile.accessToken || null,
      });
      await user.save();
    } else {
      let dirty = false;
      if (!user.emailVerified) {
        user.emailVerified = true;
        dirty = true;
      }
      if (profile.accessToken && user.githubAccessToken !== profile.accessToken) {
        user.githubAccessToken = profile.accessToken;
        dirty = true;
      }
      if (!user.handle && profile.username) {
        user.handle = profile.username;
        dirty = true;
      }
      if (!user.picture && profile.avatarUrl) {
        user.picture = profile.avatarUrl;
        dirty = true;
      }
      if (dirty) {
        await user.save();
      }
    }

    // Bind the browser session during POST /oauth/exchange so X-Browser-Id can be enforced.
    const exchangeCode = createExchangeCode({ userId: String(user._id), user: user.toPublic() });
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
