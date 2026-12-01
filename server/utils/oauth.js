/**
 * server/utils/oauth.js
 * Purpose: OAuth 2.0 helpers for GitHub.
 * Handles provider config, PKCE-like state tokens, exchange codes, and profile fetching.
 *
 * Where it fits:
 *   Used by authRoutes.js for the OAuth flow:
 *   1. GET /api/auth/:provider → createState + buildAuthorizeUrl → redirect user
 *   2. GET /api/auth/:provider/callback → consumeState + fetchProviderProfile + createExchangeCode → redirect to client with exchange code
 *   3. POST /api/auth/oauth/exchange → consumeExchangeCode → returns JWT + user
 *   State tokens (10 min TTL) prevent CSRF; exchange codes (2 min TTL) are single-use
 *   and carry the JWT + user to the client without exposing tokens in the URL.
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-19 (origin branch Daniil-Sprint2, commit "feat: add OAuth authentication support for GitHub and Cardiff GitLab")
 *   Contributors: c24059454 (1 commit)
 */
// server/utils/oauth.js
// OAuth 2.0 helpers for GitHub.
// Uses Node's built-in fetch and short-lived in-memory state/exchange stores.
// Created by c24059454 on 2026-11-19 (branch Daniil-Sprint2, commit "feat: add OAuth authentication support for GitHub and Cardiff GitLab")

const crypto = require('crypto');

// TTLs for in-memory stores (milliseconds).
const STATE_TTL_MS = 10 * 60 * 1000;      // 10 minutes — state token for OAuth CSRF protection
const EXCHANGE_TTL_MS = 2 * 60 * 1000;    // 2 minutes — exchange code returned to client
const MAX_OAUTH_ENTRIES = 1000;
const OAUTH_FETCH_TIMEOUT_MS = 10_000;

const states = new Map();
const exchangeCodes = new Map();

/**
 * Removes expired entries from a Map store (states or exchangeCodes).
 * Called at the start of each create/consume operation.
 * @param {Map} map - The Map to prune
 */
function pruneExpired(map) {
  const now = Date.now();
  for (const [key, value] of map.entries()) {
    if (!value || value.expiresAt <= now) {
      map.delete(key);
    }
  }
}

/**
 * Builds the OAuth provider configuration object from environment variables.
 * Supports 'github'.
 * Reads CLIENT_URL, SERVER_URL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET from process.env
 * with sensible defaults.
 * @param {string} provider - 'github'
 * @returns {Object|null} Config object with URLs, credentials, and metadata; null if unknown provider
 */
function getOAuthConfig(provider) {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const serverUrl = (
    process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5001}`
  ).replace(/\/$/, '');

  if (provider === 'github') {
    const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
    return {
      provider: 'github',
      baseUrl: 'https://github.com',
      clientId,
      clientSecret,
      clientUrl,
      serverUrl,
      redirectUri: `${serverUrl}/api/auth/github/callback`,
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      userUrl: 'https://api.github.com/user',
      emailsUrl: 'https://api.github.com/user/emails',
      scope: (process.env.GITHUB_OAUTH_SCOPE || '').trim() || 'read:user user:email',
      label: 'GitHub',
      configured: Boolean(clientId && clientSecret),
    };
  }

  return null;
}

/**
 * Creates a new CSRF state token for the OAuth authorize redirect.
 * Stores provider + returnTo ('login' or 'signup') with 10-min expiry.
 * Single-use: consumeState() deletes it on validation.
 * @param {string} provider - 'gitlab' or 'github'
 * @param {string} returnTo - 'login' or 'signup' (where to send user after exchange)
 * @returns {string} Hex-encoded random state token
 */
function createState(provider, returnTo = 'login') {
  pruneExpired(states);
  if (states.size >= MAX_OAUTH_ENTRIES) {
    const oldestKey = states.keys().next().value;
    if (oldestKey !== undefined) states.delete(oldestKey);
  }
  const state = crypto.randomBytes(24).toString('hex');
  states.set(state, {
    provider,
    returnTo: returnTo === 'signup' ? 'signup' : 'login',
    expiresAt: Date.now() + STATE_TTL_MS,
  });
  return state;
}

/**
 * Consumes and validates a state token from the OAuth callback.
 * Deletes the state on success (single-use) or if expired/mismatched.
 * Returns the stored { provider, returnTo } if valid, null otherwise.
 * @param {string} state - State token from callback query
 * @param {string} expectedProvider - 'gitlab' or 'github' (must match stored provider)
 * @returns {Object|null} { provider, returnTo } or null if invalid/expired/wrong provider
 */
function consumeState(state, expectedProvider) {
  pruneExpired(states);
  if (typeof state !== 'string' || !state) return null;
  const entry = states.get(state);
  states.delete(state); // single-use: always delete
  if (!entry || entry.expiresAt <= Date.now() || entry.provider !== expectedProvider) {
    return null;
  }
  return { provider: entry.provider, returnTo: entry.returnTo };
}

/**
 * Creates a short-lived exchange code carrying the user + JWT.
 * Returned to the client via redirect; client POSTs it to /oauth/exchange.
 * Single-use: consumeExchangeCode() deletes it on validation.
 * @param {Object} payload - { user: { id, email, name }, token: JWT }
 * @returns {string} Hex-encoded random exchange code
 */
function createExchangeCode(payload) {
  pruneExpired(exchangeCodes);
  if (exchangeCodes.size >= MAX_OAUTH_ENTRIES) {
    const oldestKey = exchangeCodes.keys().next().value;
    if (oldestKey !== undefined) exchangeCodes.delete(oldestKey);
  }
  const code = crypto.randomBytes(24).toString('hex');
  exchangeCodes.set(code, {
    userId: payload.userId,
    user: payload.user,
    expiresAt: Date.now() + EXCHANGE_TTL_MS,
  });
  return code;
}

/**
 * Consumes and validates an exchange code from the client.
 * Deletes the code on success (single-use) or if expired.
 * @param {string} code - Exchange code from client POST body
 * @returns {Object|null} { userId, user } or null if invalid/expired
 */
function consumeExchangeCode(code) {
  pruneExpired(exchangeCodes);
  if (typeof code !== 'string' || !code) return null;
  const entry = exchangeCodes.get(code);
  exchangeCodes.delete(code); // single-use: always delete
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return {
    userId: entry.userId,
    user: entry.user,
  };
}

/**
 * Builds the provider's authorize URL with client_id, redirect_uri, scope, state.
 * @param {Object} config - Provider config from getOAuthConfig()
 * @param {string} state - CSRF state token from createState()
 * @returns {string} Full authorize URL
 */
function buildAuthorizeUrl(config, state) {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', config.scope);
  url.searchParams.set('state', state);
  return url.toString();
}

/**
 * Builds the client-side redirect URL (hash route) with optional query params.
 * Used after OAuth callback to send the user back to the SPA with the exchange code.
 * @param {string} clientUrl - Base client URL (e.g. http://localhost:5173)
 * @param {string} route - Hash route without leading # (e.g. 'login', 'signup')
 * @param {Object} params - Query params to append
 * @returns {string} Full client URL with hash and query
 */
function buildClientRedirect(clientUrl, route, params = {}) {
  const cleanRoute = String(route || 'login').replace(/^#/, '');
  const query = new URLSearchParams(params).toString();
  return query ? `${clientUrl}/#${cleanRoute}?${query}` : `${clientUrl}/#${cleanRoute}`;
}

/**
 * Normalizes an OAuth provider's name field into a valid display name (2–60 chars).
 * Falls back to email local-part, then 'user'.
 * @param {string} rawName - Name from provider profile
 * @param {string} email - Email from provider profile
 * @returns {string} Normalized name
 */
function normalizeOAuthName(rawName, email) {
  const candidate = String(rawName || '').trim().slice(0, 60);
  if (candidate.length >= 2) return candidate;
  const localPart = String(email || 'user').split('@')[0].trim().slice(0, 60);
  if (localPart.length >= 2) return localPart;
  return `${localPart || 'u'} user`.slice(0, 60);
}

/**
 * Normalizes an OAuth provider's username/login into a valid User.handle (max 40 chars, [A-Za-z0-9_.-]).
 * @param {string} rawHandle - Login/username from provider profile
 * @returns {string} Normalized handle or empty string
 */
function normalizeOAuthHandle(rawHandle) {
  return String(rawHandle || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, 40);
}

/**
 * Validates and normalizes an HTTPS OAuth avatar URL (max 2048 chars, no credentials).
 * @param {string} rawUrl - Avatar URL from provider profile
 * @returns {string} Normalized HTTPS URL or empty string
 */
function normalizeOAuthAvatarUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password
    ) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Normalizes a GitHub login/username into a valid Kardex handle (<= 40 chars, [A-Za-z0-9_.-]).
 * @param {string} rawHandle - Handle or login from OAuth provider
 * @returns {string} Sanitized handle or ''
 */
function normalizeOAuthHandle(rawHandle) {
  return String(rawHandle || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, 40);
}

/**
 * Validates and normalizes a GitHub HTTPS avatar URL.
 * Accepts only https:// URLs without credentials hosted on github.com or *.githubusercontent.com.
 * @param {string} rawUrl - Avatar URL from OAuth provider
 * @returns {string} Normalized URL or ''
 */
function normalizeOAuthAvatarUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return '';
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host !== 'avatars.githubusercontent.com' &&
    !host.endsWith('.githubusercontent.com') &&
    host !== 'github.com'
  ) {
    return '';
  }
  return parsed.toString();
}

/**
 * Safely parses JSON from a fetch Response, returning {} on failure.
 * Prevents crashes from non-JSON error responses (HTML error pages, etc.).
 * @param {Response} response - Fetch Response object
 * @returns {Promise<Object>} Parsed JSON or empty object
 */
async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

/**
 * Exchanges the authorization code for an access token and fetches the user profile.
 * For GitHub: fetches /user, then /user/emails if profile.email is null; picks primary+verified.
 * Throws on token exchange failure, profile fetch failure, or missing email.
 * @param {string} provider - 'github'
 * @param {Object} config - Provider config from getOAuthConfig()
 * @param {string} code - Authorization code from OAuth callback
 * @param {Function} fetchImpl - Fetch implementation (allows test injection)
 * @returns {Promise<Object>} { providerId, name, email }
 * @throws {Error} On token exchange failure, profile fetch failure, or missing email
 */
async function fetchProviderProfile(provider, config, code, fetchImpl = fetch) {
  const tokenParams = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code: String(code),
    redirect_uri: config.redirectUri,
  });

  const tokenRes = await fetchImpl(config.tokenUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'cm6311-group-10',
    },
    body: tokenParams.toString(),
    signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS),
  });
  const tokenJson = await readJsonSafe(tokenRes);
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description ||
        tokenJson.error ||
        `${config.label} rejected the authorization code.`
    );
  }

  const accessToken = tokenJson.access_token;

  if (provider === 'github') {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'cm6311-group-10',
    };
    const userRes = await fetchImpl(config.userUrl, {
      headers,
      signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS),
    });
    const profile = await readJsonSafe(userRes);
    if (!userRes.ok || profile.id == null) {
      throw new Error('Could not fetch your profile from GitHub.');
    }

    let email = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
    if (!email && config.emailsUrl) {
      const emailsRes = await fetchImpl(config.emailsUrl, {
        headers,
        signal: AbortSignal.timeout(OAUTH_FETCH_TIMEOUT_MS),
      });
      const emails = await readJsonSafe(emailsRes);
      if (emailsRes.ok && Array.isArray(emails)) {
        const picked =
          emails.find((entry) => entry.primary && entry.verified) ||
          emails.find((entry) => entry.verified);
        if (picked && typeof picked.email === 'string') {
          email = picked.email.trim().toLowerCase();
        }
      }
    }
    if (!email) {
      throw new Error(
        'GitHub did not provide a verified email address. Check your GitHub email settings.'
      );
    }
    return {
      providerId: String(profile.id),
      name: profile.name || profile.login || '',
      email,
      username: normalizeOAuthHandle(profile.login || ''),
      avatarUrl: normalizeOAuthAvatarUrl(profile.avatar_url || ''),
      accessToken,
    };
  }

  throw new Error('Unsupported OAuth provider.');
}

module.exports = {
  getOAuthConfig,
  createState,
  consumeState,
  createExchangeCode,
  consumeExchangeCode,
  buildAuthorizeUrl,
  buildClientRedirect,
  normalizeOAuthName,
  normalizeOAuthHandle,
  normalizeOAuthAvatarUrl,
  fetchProviderProfile,
};
