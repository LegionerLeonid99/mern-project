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

// 30 days matches the "Remember for 30 days" tick box on the login page.
const TOKEN_TTL = '30d';

// Sessions are scoped to the server process lifetime unless the user asked to
// stay signed in. A random id is minted at every boot and stamped into each
// token (b claim); tokens signed by a previous process fail verification, so a
// freshly restarted server starts with no logged-in users. Tokens carrying the
// r claim ("Remember for 30 days" ticked at sign-in) skip this check and stay
// valid until their 30-day TTL, exactly as the login page promises.
const BOOT_ID = crypto.randomUUID();

/**
 * Returns the JWT secret from env or a development fallback.
 * Warns once on first use of the fallback so it gets fixed before deployment.
 * @returns {string} The JWT secret
 */
function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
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
 * Payload contains { sub: userId (string), email, b: BOOT_ID, [r: true] } — no roles or permissions.
 * Token expires in 30 days (TOKEN_TTL). When `remember` is set the `r` claim is added,
 * which exempts the token from the boot binding (see verifyToken) so "Remember for
 * 30 days" sessions survive a server restart until their TTL runs out.
 * @param {Object} user - Mongoose user document (must have _id and email)
 * @param {Object} [options] - { remember?: boolean } true for 30-day remembered sessions
 * @returns {string} Signed JWT (expires in 30d)
 */
function signToken(user, { remember = false } = {}) {
  const payload = { sub: String(user._id), email: user.email, b: BOOT_ID };
  if (remember) payload.r = true; // 30-day "stay signed in" sessions
  return jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_TTL });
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
function attachUser(User) {
  return async function attachUserMiddleware(req, res, next) {
    const payload = tokenFromRequest(req);
    if (payload) {
      // Deleted account or bad id: req.user simply stays unset.
      req.user = (await User.findById(payload.sub).lean()) || undefined;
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

module.exports = { signToken, verifyToken, tokenFromRequest, attachUser, requireAuth };
