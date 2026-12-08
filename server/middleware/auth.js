/**
 * server/middleware/auth.js
 * Purpose: JWT sign/verify helpers and Express middleware to attach the authenticated user.
 *
 * Where it fits:
 *   This module provides the core authentication primitives used by the auth routes
 *   (server/routes/authRoutes.js) and mounted globally in server/index.js via
 *   attachUser(User). The JWT payload carries { sub: userId, email, b: bootId, [r: true] }.
 *   Token TTL is 30 days
 *   (matching the "Remember for 30 days" checkbox on the login page). Tokens signed
 *   with the remember flag (r claim) survive a server restart until their TTL; all
 *   other tokens are bound to the process that signed them (b claim), so a fresh
 *   restart starts with only the remembered users still signed in. The secret comes from
 *   JWT_SECRET in server/.env with a development fallback that warns on first use.
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 *   Contributors: c24059454 (1 commit)
 */
// server/middleware/auth.js
// Signs and checks the login tokens (JWTs) and reads them on incoming requests.
// The client sends the token as:  Authorization: Bearer ***
// Created by c24059454 on 2026-11-17 (branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")

const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const mongoose = require('mongoose');

// 30 days matches the "Remember for 30 days" tick box on the login page.
const TOKEN_TTL = '30d';
const SESSION_ONLY_TTL = '24h';
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_ONLY_TTL_MS = 24 * 60 * 60 * 1000;

// Sessions are scoped to the server process lifetime unless the user asked to
// stay signed in. A random id is minted at every boot and stamped into each
// token (b claim); tokens signed by a previous process fail verification, so a
// freshly restarted server starts with no logged-in users. Tokens carrying the
// r claim ("Remember for 30 days" ticked at sign-in) skip this check and stay
// valid until their 30-day TTL, exactly as the login page promises.
const BOOT_ID = crypto.randomUUID();

function hashBrowserId(browserId) {
  if (typeof browserId !== 'string' || !browserId.trim()) return null;
  return crypto.createHash('sha256').update(browserId.trim()).digest('hex');
}

function readBrowserId(req) {
  const headerId = req?.headers?.['x-browser-id'];
  if (typeof headerId === 'string' && headerId.trim()) return headerId.trim();
  const bodyId = req?.body?.browserId;
  if (typeof bodyId === 'string' && bodyId.trim()) return bodyId.trim();
  return '';
}

// Most browsers/devices an account can be signed in on at once. When it is exceeded the
// oldest sign-ins are dropped, so a stray session can never pile up without limit.
const MAX_SESSIONS = 10;

// A stored sign-in is live while it has not expired and, unless "Remember me" was ticked,
// was issued by this server process (see BOOT_ID above).
function isSessionLive(session, { now = new Date(), bootId = BOOT_ID } = {}) {
  if (!session?.sessionId) return false;
  if (session.expiresAt && new Date(session.expiresAt).getTime() <= now.getTime()) return false;
  return session.remembered === true || session.bootId === bootId;
}

function findLiveSession(user, sessionId, opts = {}) {
  if (!sessionId) return null;
  const sessions = Array.isArray(user?.sessions) ? user.sessions : [];
  const match = sessions.find((session) => session?.sessionId === sessionId);
  return match && isSessionLive(match, opts) ? match : null;
}

/**
 * Builds a new sign-in for a browser and its signed token, without touching the user.
 * The stored entry is keyed by the hash of the browser id; a request with no browser id
 * (a script) gets a random hash so it can never collide with a real browser.
 */
function createUserSession(user, { remember = false, browserId = '', now = new Date(), bootId = BOOT_ID } = {}) {
  const sessionId = crypto.randomUUID();
  const browserHash = hashBrowserId(browserId);
  const ttlMs = remember ? REMEMBER_TTL_MS : SESSION_ONLY_TTL_MS;
  const session = {
    sessionId,
    browserHash: browserHash || hashBrowserId(crypto.randomUUID()),
    expiresAt: new Date(now.getTime() + ttlMs),
    bootId,
    remembered: Boolean(remember),
  };
  const token = signToken(user, { remember: Boolean(remember), sessionId, browserHash });
  return { session, sessionId, browserHash, token };
}

// Adds a sign-in to an in-memory list: drops the same browser's older entry, expired
// and dead entries, and the oldest ones beyond MAX_SESSIONS.
function withNewSession(sessions, session, opts = {}) {
  const kept = (Array.isArray(sessions) ? sessions : [])
    .map((entry) => (typeof entry?.toObject === 'function' ? entry.toObject() : entry))
    .filter((entry) => entry.browserHash !== session.browserHash && isSessionLive(entry, opts));
  return [...kept.slice(-(MAX_SESSIONS - 1)), session];
}

/**
 * Signs the user in on one browser (used when the document is saved afterwards, e.g. on
 * register). Other browsers stay signed in; this browser's previous sign-in is replaced.
 */
function bindUserSession(user, options = {}) {
  const created = createUserSession(user, options);
  user.sessions = withNewSession(user.sessions, created.session, options);
  return { sessionId: created.sessionId, browserHash: created.browserHash, token: created.token };
}

/**
 * MongoDB update (an aggregation pipeline) that adds a sign-in atomically: it replaces the
 * same browser's entry, drops expired ones, keeps at most MAX_SESSIONS, and sets any extra
 * fields. Use it with findOneAndUpdate(..., { updatePipeline: true }) so two sign-ins
 * happening at the same moment cannot overwrite each other.
 */
function addSessionUpdate(session, extraFields = {}, { now = new Date() } = {}) {
  return [
    {
      $set: {
        ...extraFields,
        sessions: {
          $concatArrays: [
            {
              $slice: [
                {
                  $filter: {
                    input: { $ifNull: ['$sessions', []] },
                    as: 'entry',
                    cond: {
                      $and: [
                        { $ne: ['$$entry.browserHash', session.browserHash] },
                        { $gt: ['$$entry.expiresAt', now] },
                      ],
                    },
                  },
                },
                -(MAX_SESSIONS - 1),
              ],
            },
            [{ $literal: session }],
          ],
        },
      },
    },
  ];
}

/**
 * Signs out. With a sessionId only that browser's sign-in is removed (logout); without one
 * every sign-in is removed (password change or reset).
 */
function clearUserSession(user, sessionId) {
  if (!user) return;
  if (!sessionId) {
    user.sessions = [];
    return;
  }
  const sessions = Array.isArray(user.sessions) ? user.sessions : [];
  user.sessions = sessions.filter((entry) => entry?.sessionId !== sessionId);
}

function validateActiveSessionForRequest(user, payload, req, opts = {}) {
  const session = findLiveSession(user, payload?.sid, opts);
  if (!session) return false;
  const reqBrowserId = readBrowserId(req);
  if (payload.bh) {
    if (!reqBrowserId) return false;
    const reqHash = hashBrowserId(reqBrowserId);
    if (reqHash !== payload.bh || reqHash !== session.browserHash) return false;
  } else if (reqBrowserId) {
    return false;
  }
  return true;
}

/**
 * Returns the JWT secret from env or a development fallback.
 * Warns once on first use of the fallback so it gets fixed before deployment.
 * @returns {string} The JWT secret
 */
function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production.');
  }
  // No secret configured: use a development fallback so the app still works,
  // but warn so it gets fixed before any real deployment.
  if (!getJwtSecret.warned) {
    getJwtSecret.warned = true;
    console.warn('Warning: JWT_SECRET is not set in server/.env — using a development fallback secret.');
  }
  return 'cm6311-dev-secret-change-me';
}

/**
 * Creates a signed JWT for a user.
 * Payload contains { sub: userId (string), email, b: BOOT_ID, [r: true], [sid], [bh] }.
 * Token expires in 30 days (TOKEN_TTL) when remembered, or 24h (SESSION_ONLY_TTL) otherwise.
 * @param {Object} user - Mongoose user document (must have _id and email)
 * @param {Object} [options] - { remember?: boolean, sessionId?: string, browserHash?: string|null }
 * @returns {string} Signed JWT
 */
function signToken(user, { remember = false, sessionId, browserHash } = {}) {
  const payload = { sub: String(user._id), email: user.email, b: BOOT_ID };
  if (remember) payload.r = true; // 30-day "stay signed in" sessions
  if (sessionId) payload.sid = sessionId;
  if (browserHash) payload.bh = browserHash;
  return jwt.sign(payload, getJwtSecret(), { expiresIn: remember ? TOKEN_TTL : SESSION_ONLY_TTL });
}

/**
 * Verifies a JWT and returns the payload.
 * Returns null for any verification failure (expired, malformed, wrong secret, tampered).
 * "Remember" tokens (r claim, up to their 30d TTL) stay valid across server restarts;
 * every other token must carry the CURRENT process boot id (b claim), so a fresh
 * restart leaves all not-remembered sessions logged out.
 * Does not throw — callers check for null.
 * @param {string} token - The JWT to verify
 * @returns {Object|null} Decoded payload { sub, email, iat, exp } or null if invalid/expired
 */
function verifyToken(token) {
  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (payload.r === true) return payload; // remembered 30-day sessions survive restarts
    // Otherwise the token must come from this process boot — tokens minted by a
    // previous server process (or before this claim existed) are rejected.
    return payload.b === BOOT_ID ? payload : null;
  } catch {
    return null;
  }
}

/**
 * Extracts and verifies the Bearer token from the Authorization header.
 * Expected header format: "Authorization: Bearer <token>"
 * Returns null if header missing, not Bearer scheme, or token invalid.
 * @param {Object} req - Express request object
 * @returns {Object|null} Token payload or null if missing/invalid
 */
function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice('Bearer '.length).trim());
}

/**
 * Express middleware: attaches req.user when a valid JWT is present.
 * Does NOT block the request — routes that require auth must check req.user
 * themselves or use requireAuth.
 * Looks up the user by ID from the token payload (sub claim).
 * Deleted account or bad id: req.user simply stays unset (undefined).
 * @param {Model} User - Mongoose User model
 * @returns {Function} Express middleware
 */
const SESSION_SELECT = '+sessions';

function attachUser(User) {
  return async function attachUserMiddleware(req, res, next) {
    const payload = tokenFromRequest(req);
    if (
      payload &&
      mongoose.connection.readyState === 1 &&
      mongoose.isValidObjectId(payload.sub)
    ) {
      try {
        // Deleted account, bad id, or session revoked / used from another browser: req.user stays unset.
        const user = await User.findById(payload.sub).select(SESSION_SELECT).lean();
        if (user && validateActiveSessionForRequest(user, payload, req)) {
          const safeUser = { ...user };
          delete safeUser.sessions;
          req.user = safeUser;
        }
      } catch {
        // Leave req.user unset if lookup fails so public routes still respond.
      }
    }
    next();
  };
}

/**
 * Express middleware: hard auth guard — responds 401 unless req.user is set.
 * Must be used after attachUser (which populates req.user).
 * Returns a JSON error response with ok: false for consistent API error shape.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Next middleware
 */
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Please sign in first.' });
  }
  return next();
}

module.exports = {
  signToken,
  verifyToken,
  tokenFromRequest,
  attachUser,
  requireAuth,
  BOOT_ID,
  SESSION_SELECT,
  getJwtSecret,
  hashBrowserId,
  readBrowserId,
  MAX_SESSIONS,
  isSessionLive,
  findLiveSession,
  createUserSession,
  bindUserSession,
  addSessionUpdate,
  clearUserSession,
  validateActiveSessionForRequest,
};
