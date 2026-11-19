// Session storage and the /api/auth calls (sign up, sign in, who am I).
// The token from the server is kept in the browser: localStorage when
// "Remember for 30 days" is ticked, sessionStorage otherwise (cleared at tab close).

// Same base URL rules as api/tasks.js; VITE_API_BASE_URL wins when set.
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

const SESSION_KEY = 'g10.session'; // { token, user }

export function saveSession(session, remember = true) {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    const store = remember ? window.localStorage : window.sessionStorage;
    store.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors (private mode, quota)
  }
}

export function getSession() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY) || window.sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

// Headers for fetch calls that should run as the signed-in user.
export function authHeaders(extra = {}) {
  const session = getSession();
  return session?.token ? { ...extra, Authorization: `Bearer ${session.token}` } : extra;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  // Every auth call carries the saved token when there is one (needed by /me).
  const headers = authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : {})
  let response;
  try {
    response = await fetch(`${API_BASE}/api/auth${path}`, {
      method,
      signal,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Cannot reach the server. Check that the backend is running.', { cause: error });
  }
  let envelope;
  try {
    envelope = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response.');
  }
  if (!response.ok || envelope.ok === false) {
    throw new Error(envelope.error || 'The request failed. Please try again.');
  }
  // The team envelope is { ok: true, data: {...} } — callers get the inner data.
  return envelope.data;
}

// POST /api/auth/register -> { user, token }. The new account stays signed in.
export async function signUp({ name, email, password }) {
  return request('/register', { method: 'POST', body: { name, email, password } });
}

// POST /api/auth/login -> { user, token }
export async function signIn({ email, password }) {
  return request('/login', { method: 'POST', body: { email, password } });
}

// GET /api/auth/recent -> public list of recently signed-in accounts
export async function fetchRecentUsers({ limit = 3, signal } = {}) {
  const data = await request(`/recent?limit=${encodeURIComponent(limit)}`, { signal });
  return Array.isArray(data?.users) ? data.users : [];
}

// GET /api/auth/me -> { user } (checks a saved token after a page reload)
export async function fetchMe({ signal } = {}) {
  const session = getSession();
  if (!session?.token) return null;
  try {
    const data = await request('/me', { signal });
    return data.user || null;
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    clearSession(); // expired or invalid token — start fresh
    return null;
  }
}

// POST /api/auth/forgot-password -> { sent: true, resetToken? }
export async function forgotPassword(email) {
  return request('/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() } });
}

// POST /api/auth/reset-password -> { user, token }
export async function resetPassword(token, password) {
  const data = await request('/reset-password', { method: 'POST', body: { token, password } });
  // On success the server returns a fresh JWT — persist it like signIn does.
  saveSession({ user: data.user, token: data.token }, true);
  return data;
}

export function oauthStartUrl(provider, from = 'login') {
  return `${API_BASE}/api/auth/${encodeURIComponent(provider)}?from=${encodeURIComponent(from)}`;
}

// GET /api/auth/providers -> { gitlab: {...}, github: {...} }
export async function fetchOAuthProviders({ signal } = {}) {
  return request('/providers', { signal });
}

const inFlightExchanges = new Map();

// POST /api/auth/oauth/exchange -> { user, token }
export async function exchangeOAuthCode(code, remember = true) {
  if (!code) throw new Error('Missing OAuth sign-in code.');
  if (inFlightExchanges.has(code)) {
    return inFlightExchanges.get(code);
  }
  const promise = request('/oauth/exchange', { method: 'POST', body: { code } })
    .then((data) => {
      saveSession({ user: data.user, token: data.token }, remember);
      return data;
    })
    .catch((err) => {
      inFlightExchanges.delete(code);
      throw err;
    });
  inFlightExchanges.set(code, promise);
  return promise;
}
