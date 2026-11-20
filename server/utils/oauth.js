// server/utils/oauth.js
// OAuth 2.0 helpers for Cardiff GitLab (git.cardiff.ac.uk) and GitHub.
// Uses Node's built-in fetch and short-lived in-memory state/exchange stores.

const crypto = require('crypto');

const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_TTL_MS = 2 * 60 * 1000;

const states = new Map();
const exchangeCodes = new Map();

function pruneExpired(map) {
  const now = Date.now();
  for (const [key, value] of map.entries()) {
    if (!value || value.expiresAt <= now) {
      map.delete(key);
    }
  }
}

function getOAuthConfig(provider) {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const serverUrl = (
    process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5001}`
  ).replace(/\/$/, '');

  if (provider === 'gitlab') {
    const baseUrl = (process.env.GITLAB_BASE_URL || 'https://git.cardiff.ac.uk').replace(
      /\/$/,
      ''
    );
    const clientId = (process.env.GITLAB_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GITLAB_CLIENT_SECRET || '').trim();
    return {
      provider: 'gitlab',
      baseUrl,
      clientId,
      clientSecret,
      clientUrl,
      serverUrl,
      redirectUri: `${serverUrl}/api/auth/gitlab/callback`,
      authorizeUrl: `${baseUrl}/oauth/authorize`,
      tokenUrl: `${baseUrl}/oauth/token`,
      userUrl: `${baseUrl}/api/v4/user`,
      scope: 'read_user',
      label: baseUrl.includes('git.cardiff.ac.uk') ? 'Cardiff GitLab' : 'GitLab',
      configured: Boolean(clientId && clientSecret),
    };
  }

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
      scope: 'read:user user:email',
      label: 'GitHub',
      configured: Boolean(clientId && clientSecret),
    };
  }

  return null;
}

function createState(provider, returnTo = 'login') {
  pruneExpired(states);
  const state = crypto.randomBytes(24).toString('hex');
  states.set(state, {
    provider,
    returnTo: returnTo === 'signup' ? 'signup' : 'login',
    expiresAt: Date.now() + STATE_TTL_MS,
  });
  return state;
}

function consumeState(state, expectedProvider) {
  pruneExpired(states);
  if (typeof state !== 'string' || !state) return null;
  const entry = states.get(state);
  states.delete(state);
  if (!entry || entry.expiresAt <= Date.now() || entry.provider !== expectedProvider) {
    return null;
  }
  return { provider: entry.provider, returnTo: entry.returnTo };
}

function createExchangeCode(payload) {
  pruneExpired(exchangeCodes);
  const code = crypto.randomBytes(24).toString('hex');
  exchangeCodes.set(code, {
    user: payload.user,
    token: payload.token,
    expiresAt: Date.now() + EXCHANGE_TTL_MS,
  });
  return code;
}

function consumeExchangeCode(code) {
  pruneExpired(exchangeCodes);
  if (typeof code !== 'string' || !code) return null;
  const entry = exchangeCodes.get(code);
  exchangeCodes.delete(code);
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return { user: entry.user, token: entry.token };
}

function buildAuthorizeUrl(config, state) {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', config.scope);
  url.searchParams.set('state', state);
  return url.toString();
}

function buildClientRedirect(clientUrl, route, params = {}) {
  const cleanRoute = String(route || 'login').replace(/^#/, '');
  const query = new URLSearchParams(params).toString();
  return query ? `${clientUrl}/#${cleanRoute}?${query}` : `${clientUrl}/#${cleanRoute}`;
}

function normalizeOAuthName(rawName, email) {
  const candidate = String(rawName || '').trim().slice(0, 60);
  if (candidate.length >= 2) return candidate;
  const localPart = String(email || 'user').split('@')[0].trim().slice(0, 60);
  if (localPart.length >= 2) return localPart;
  return `${localPart || 'u'} user`.slice(0, 60);
}

async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function fetchProviderProfile(provider, config, code, fetchImpl = fetch) {
  const tokenParams = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code: String(code),
    redirect_uri: config.redirectUri,
  });
  if (provider === 'gitlab') {
    tokenParams.set('grant_type', 'authorization_code');
  }

  const tokenRes = await fetchImpl(config.tokenUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'cm6311-group-10',
    },
    body: tokenParams.toString(),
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

  if (provider === 'gitlab') {
    const userRes = await fetchImpl(config.userUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'User-Agent': 'cm6311-group-10',
      },
    });
    const profile = await readJsonSafe(userRes);
    if (!userRes.ok || profile.id == null) {
      throw new Error(`Could not fetch your profile from ${config.label}.`);
    }
    const email = String(profile.email || profile.commit_email || profile.public_email || '')
      .trim()
      .toLowerCase();
    if (!email) {
      throw new Error(
        `${config.label} did not provide an email address. Ensure your email is visible and the read_user scope is enabled.`
      );
    }
    return {
      providerId: String(profile.id),
      name: profile.name || profile.username || '',
      email,
    };
  }

  if (provider === 'github') {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'cm6311-group-10',
    };
    const userRes = await fetchImpl(config.userUrl, { headers });
    const profile = await readJsonSafe(userRes);
    if (!userRes.ok || profile.id == null) {
      throw new Error('Could not fetch your profile from GitHub.');
    }

    let email = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
    if (!email && config.emailsUrl) {
      const emailsRes = await fetchImpl(config.emailsUrl, { headers });
      const emails = await readJsonSafe(emailsRes);
      if (emailsRes.ok && Array.isArray(emails)) {
        const picked =
          emails.find((entry) => entry.primary && entry.verified) ||
          emails.find((entry) => entry.verified) ||
          emails[0];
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
  fetchProviderProfile,
};
