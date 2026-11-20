// server/middleware/auth.js
// Signs and checks the login tokens (JWTs) and reads them on incoming requests.
// The client sends the token as:  Authorization: Bearer <token>

const jwt = require('jsonwebtoken');

// 30 days matches the "Remember for 30 days" tick box on the login page.
const TOKEN_TTL = '30d';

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

// Makes the token for a logged-in user.
function signToken(user) {
  return jwt.sign({ sub: String(user._id), email: user.email }, getJwtSecret(), { expiresIn: TOKEN_TTL });
}

// Verifies a token. Returns the payload, or null when the token is bad or expired.
function verifyToken(token) {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
}

// Reads "Authorization: Bearer <token>" from a request. Returns the payload or null.
function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice('Bearer '.length).trim());
}

// Optional auth: when a valid token is present, attaches req.user.
// Routes that need a user check req.user themselves (or use requireAuth).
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

// Hard auth: stops with 401 unless a valid token identified a real user.
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: 'Please sign in first.' });
  }
  return next();
}

module.exports = { signToken, verifyToken, tokenFromRequest, attachUser, requireAuth };
