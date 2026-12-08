
// Session storage and the /api/auth calls (sign up, sign in, logout, who am I).
// The token from the server is kept in the browser: localStorage when
// "Remember for 30 days" is ticked, sessionStorage otherwise (cleared at tab close).

import {
  mergeClientRecentUsers,
  normalizeEmail,
  readRecentLogins,
  recordRecentLogin,
  removeRecentLoginByEmail,
} from '../utils/recentLogins.js';

// Same base URL rules as api/tasks.js; VITE_API_BASE_URL wins when set.
export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

const SESSION_KEY = 'g10.session'; // { token, user }
const SAVED_ACCOUNTS_KEY = 'g10.savedAccounts'; // [{ user, token, remember }]
const BROWSER_ID_KEY = 'g10.browserId';
const MAX_SAVED_ACCOUNTS = 5;

let cachedBrowserId = '';

function generateBrowserId() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// Persistent per-browser identifier sent via X-Browser-Id and auth payloads so
// the server can bind an active session exclusively to this browser.
export function getBrowserId() {
  if (typeof window === 'undefined') return '';
  if (cachedBrowserId) return cachedBrowserId;
  try {
    const existing = window.localStorage.getItem(BROWSER_ID_KEY);
    if (existing && existing.trim()) {
      cachedBrowserId = existing.trim();
      return cachedBrowserId;
    }
    const created = generateBrowserId();
    window.localStorage.setItem(BROWSER_ID_KEY, created);
    cachedBrowserId = created;
    return cachedBrowserId;
  } catch {
    if (!cachedBrowserId) cachedBrowserId = generateBrowserId();
    return cachedBrowserId;
  }
}

function readSavedFrom(store) {
  try {
    const raw = store.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedTo(store, list) {
  try {
    if (list.length === 0) store.removeItem(SAVED_ACCOUNTS_KEY);
    else store.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors (private mode, quota)
  }
}

// Keep a deduplicated list of signed-in accounts per storage tier so users can
// swap between active accounts without re-entering passwords, respecting the
// "Remember for 30 days" preference of each account.
function upsertSavedAccount(session, remember) {
  const email = normalizeEmail(session?.user?.email);
  if (!session?.token || !email) return;
  const keepOther = (list) => list.filter((entry) => normalizeEmail(entry?.user?.email) !== email);
  const localOthers = keepOther(readSavedFrom(window.localStorage));
  const sessionOthers = keepOther(readSavedFrom(window.sessionStorage));
  const entry = { user: session.user, token: session.token, remember: Boolean(remember) };
  if (remember) {
    writeSavedTo(window.localStorage, [entry, ...localOthers].slice(0, MAX_SAVED_ACCOUNTS));
    writeSavedTo(window.sessionStorage, sessionOthers);
  } else {
    writeSavedTo(window.localStorage, localOthers);
    writeSavedTo(window.sessionStorage, [entry, ...sessionOthers].slice(0, MAX_SAVED_ACCOUNTS));
  }
}

function deleteSavedAccountByEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const filterOut = (list) => list.filter((entry) => normalizeEmail(entry?.user?.email) !== normalized);
  writeSavedTo(window.localStorage, filterOut(readSavedFrom(window.localStorage)));
  writeSavedTo(window.sessionStorage, filterOut(readSavedFrom(window.sessionStorage)));
}

export function saveSession(session, remember = true, { silent = false } = {}) {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    const store = remember ? window.localStorage : window.sessionStorage;
    store.setItem(SESSION_KEY, JSON.stringify(session));
    upsertSavedAccount(session, remember);
    if (session?.user) {
      recordRecentLogin(session.user, window.localStorage);
    }
  } catch {
    // ignore storage errors (private mode, quota)
  }
  // Notify reactive listeners (App guard, Header, Menu, Preferences) in the same tab.
  if (!silent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sessionchange', { detail: session }));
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

export function isSessionRemembered() {
  try {
    return Boolean(window.localStorage.getItem(SESSION_KEY));
  } catch {
    return true;
  }
}

export function clearSession() {
  const currentEmail = getSession()?.user?.email;
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    if (currentEmail) deleteSavedAccountByEmail(currentEmail);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sessionchange', { detail: null }));
  }
}

// Merge saved accounts from sessionStorage and localStorage, deduplicated by email.
export function getSavedAccounts() {
  if (typeof window === 'undefined') return [];
  const merged = [...readSavedFrom(window.sessionStorage), ...readSavedFrom(window.localStorage)];
  const seen = new Set();
  const valid = [];
  for (const entry of merged) {
    const email = normalizeEmail(entry?.user?.email);
    if (!entry?.token || !email || seen.has(email)) continue;
    seen.add(email);
    valid.push(entry);
  }
  return valid;
}

async function revokeTokenOnServer(token) {
  if (!token) return;
  const browserId = getBrowserId();
  try {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(browserId && { 'X-Browser-Id': browserId }),
      },
    });
  } catch {
    // Best-effort revocation so network errors never trap the user locally signed in.
  }
}

export async function logout() {
  const token = getSession()?.token;
  if (token) {
    await revokeTokenOnServer(token);
  }
  clearSession();
}

// SPRINT 4 - Profile picture integration for recent logins.
// Pass browser storage to the recent login helper so each account
// can retrieve its own saved profile picture from the profile cache.
// Preserve existing recent login and saved account functionality.
export function getRecentLogins(limit = 5) {
  if (typeof window === 'undefined') return [];
  return mergeClientRecentUsers(
    readRecentLogins(window.localStorage, limit),
    getSavedAccounts(),
    limit,
    window.localStorage
  );
}

export function removeRecentLogin(email) {
  if (typeof window === 'undefined') return;
  removeRecentLoginByEmail(email, window.localStorage);
  window.dispatchEvent(new CustomEvent('sessionchange', { detail: getSession() }));
}

export function removeSavedAccount(email) {
  if (typeof window === 'undefined') return;
  const normalized = normalizeEmail(email);
  const match = getSavedAccounts().find((entry) => normalizeEmail(entry?.user?.email) === normalized);
  if (match?.token) {
    void revokeTokenOnServer(match.token);
  }
  deleteSavedAccountByEmail(email);
  removeRecentLoginByEmail(email, window.localStorage);
  window.dispatchEvent(new CustomEvent('sessionchange', { detail: getSession() }));
}

// Swap the active browser session to another saved account and reset project selection
// so the incoming user does not inherit the previous user's active project context.
// `silent` skips the change events so a caller that fires them once itself avoids every
// listener refetching several times in a row.
export function switchAccount(email, { silent = false } = {}) {
  const normalized = normalizeEmail(email);
  const match = getSavedAccounts().find((entry) => normalizeEmail(entry?.user?.email) === normalized);
  if (!match) return null;
  saveSession({ user: match.user, token: match.token }, match.remember, { silent });
  try {
    window.localStorage.removeItem('activeProjectId');
    window.localStorage.removeItem('activeProjectName');
  } catch {
    // ignore storage errors
  }
  if (!silent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('activeprojectchange'));
    window.dispatchEvent(new Event('projectschange'));
  }
  return { user: match.user, token: match.token };
}

// Switch to a saved account and confirm its JWT against /api/auth/me (refreshing lastLoginAt).
// Dispatches 'userswitch' lifecycle events ('loading' -> 'phase-in' | 'idle') so App.jsx
// can show the transition overlay and phase in the incoming user's workspace.
export async function verifyAndSwitchAccount(email) {
  const normalized = normalizeEmail(email);
  const target = getSavedAccounts().find((entry) => normalizeEmail(entry?.user?.email) === normalized);
  if (!target) return { ok: false, notFound: true, email };

  const targetName = target.user?.name || email;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('userswitch', { detail: { phase: 'loading', email, name: targetName } }));
  }

  try {
    const browserId = getBrowserId();
    // Hold the transition overlay briefly so the switch feels intentional rather than flickering.
    const minDelay = new Promise((resolve) => setTimeout(resolve, 150));
    const verifyRequest = (async () => {
      let response;
      try {
        response = await fetch(`${API_BASE}/api/auth/me`, {
          headers: {
            ...(browserId && { 'X-Browser-Id': browserId }),
            Authorization: `Bearer ${target.token}`,
          },
        });
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw new Error('Cannot reach the server. Check that the backend is running.', { cause: error });
      }
      if (response.status === 401) {
        return { expired: true, user: null };
      }
      let envelope;
      try {
        envelope = await response.json();
      } catch {
        throw new Error('The server returned an unexpected response.');
      }
      if (!response.ok || envelope.ok === false) {
        const err = new Error(envelope.error || 'The request failed. Please try again.');
        err.status = response.status;
        throw err;
      }
      return { expired: false, user: envelope.data?.user || null };
    })();

    const [verification] = await Promise.all([verifyRequest, minDelay]);

    if (verification.expired || !verification.user) {
      deleteSavedAccountByEmail(email);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sessionchange', { detail: getSession() }));
        window.dispatchEvent(new CustomEvent('userswitch', { detail: { phase: 'idle' } }));
      }
      return { ok: false, expired: true, email };
    }

    const freshUser = verification.user;
    const switched = switchAccount(email, { silent: true });
    if (!switched) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('userswitch', { detail: { phase: 'idle' } }));
      }
      return { ok: false, notFound: true, email };
    }
    saveSession({ user: freshUser, token: target.token }, target.remember, { silent: true });

    if (typeof window !== 'undefined') {
      // One notification each (App goes to #home first; sessionchange refreshes the shell),
      // instead of the several overlapping ones that made every listener refetch repeatedly.
      window.dispatchEvent(
        new CustomEvent('userswitch', { detail: { phase: 'phase-in', email, name: freshUser.name } })
      );
      window.dispatchEvent(new CustomEvent('activeprojectchange'));
      window.dispatchEvent(new CustomEvent('sessionchange', { detail: getSession() }));
    }
    return { ok: true, user: freshUser };
  } catch (error) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('userswitch', { detail: { phase: 'idle' } }));
    }
    throw error;
  }
}

// Headers for fetch calls that should run as the signed-in user (and carry browser ID).
export function authHeaders(extra = {}) {
  const session = getSession();
  const browserId = getBrowserId();
  return {
    ...extra,
    ...(browserId && { 'X-Browser-Id': browserId }),
    ...(session?.token && { Authorization: `Bearer ${session.token}` }),
  };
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
    const err = new Error(envelope.error || 'The request failed. Please try again.');
    err.status = response.status;
    throw err;
  }
  // The team envelope is { ok: true, data: {...} } — callers get the inner data.
  return envelope.data;
}

// POST /api/auth/register -> { user, token }. The new account stays signed in.
// `remember` mirrors the Signup tick box so the server can mark the JWT as a
// 30-day remembered session (survives server restarts) or a per-boot one.
// `handle` is the new account's unique username (validated server-side).
export async function signUp({ name, handle, email, password, remember = true }) {
  return request('/register', {
    method: 'POST',
    body: { name, handle, email, password, remember: Boolean(remember), browserId: getBrowserId() },
  });
}

// POST /api/auth/login -> { user, token }
// `email` accepts an email address or a username (the server branches on "@").
// `remember` mirrors the "Remember for 30 days" tick box (same tiers as saveSession).
export async function signIn({ email, password, remember = true }) {
  return request('/login', {
    method: 'POST',
    body: { email, password, remember: Boolean(remember), browserId: getBrowserId() },
  });
}

// GET /api/auth/me -> { user } (checks a saved token after a page reload)
export async function fetchMe({ signal } = {}) {
  const session = getSession();
  if (!session?.token) return null;
  try {
    const data = await request('/me', { signal });
    const user = data.user || null;
    if (user) {
      // Persist the refreshed user (including latest name, email, and lastLoginAt)
      // in the same storage tier chosen when the user signed in.
      saveSession({ ...session, user }, isSessionRemembered());
    }
    return user;
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    // Only clear the stored session when the server explicitly rejects the token (401:
    // expired, tampered, or non-remembered pre-restart token). Network/5xx errors during a
    // backend restart rethrow so callers keep the locally stored 30-day session intact.
    if (error.status === 401) {
      clearSession();
      return null;
    }
    throw error;
  }
}

// Quietly checks that this tab's sign-in is still valid. A sign-in stops being valid when the
// same account signs in again in the same browser (for example in another tab): the server keeps
// one sign-in per browser, so the older tab is signed out. On a 401 this removes only this tab's
// stored sign-in (not the saved accounts, which the newer tab has just refreshed), fires
// 'sessionchange' and returns false. Network or server errors never sign anyone out (returns true).
export async function verifySessionStillActive({ signal } = {}) {
  if (!getSession()?.token) return true;
  try {
    await request('/me', { signal });
    return true;
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (error.status !== 401) return true;
    try {
      window.localStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('sessionchange', { detail: null }));
    return false;
  }
}

// POST /api/auth/forgot-password -> { sent: true, emailSent, devFallback, resetToken? }
export async function forgotPassword(email) {
  return request('/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() } });
}

// POST /api/auth/verify-email -> { user, verified: true }
export async function verifyEmail(token) {
  return request('/verify-email', {
    method: 'POST',
    body: { token: String(token || '').trim() },
  });
}

// POST /api/auth/resend-verification -> { sent: true } | { alreadyVerified: true }
export async function resendVerification(email) {
  const body = typeof email === 'string' && email.trim() ? { email: email.trim().toLowerCase() } : {};
  return request('/resend-verification', {
    method: 'POST',
    body,
  });
}

// Merge updated fields (such as emailVerified) into the active local session without rotating JWT.
export function updateSessionUser(partialUser) {
  const session = getSession();
  if (!session?.token || !session?.user || !partialUser) return null;
  const updated = { ...session, user: { ...session.user, ...partialUser } };
  saveSession(updated, isSessionRemembered());
  return updated.user;
}

// POST /api/auth/reset-password -> { user, reset: true }. A reset never signs this
// browser in: the server revokes any active session for the account, and this helper
// also clears the locally stored session/saved-account entry for that email so the
// login page must prompt for the new password (no auto-login from a stale token).
export async function resetPassword(token, password) {
  const data = await request('/reset-password', {
    method: 'POST',
    body: { token, password, browserId: getBrowserId() },
  });
  // The server returns no token on purpose. Drop any locally stored session for the
  // account that was just reset so recent-login cards cannot auto-sign the user back
  // in with a token the server has already revoked.
  const email = data.user && data.user.email;
  if (email) {
    const current = getSession();
    if (current && current.user && String(current.user.email).toLowerCase() === email.toLowerCase()) {
      clearSession();
    }
    deleteSavedAccountByEmail(email);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sessionchange', { detail: getSession() }));
    }
  }
  return data;
}

export function oauthStartUrl(provider, from = 'login') {
  return `${API_BASE}/api/auth/${encodeURIComponent(provider)}?from=${encodeURIComponent(from)}`;
}

// GET /api/auth/providers -> { github: {...} }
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
  const promise = request('/oauth/exchange', {
    method: 'POST',
    body: { code, browserId: getBrowserId() },
  })
    .then((data) => {
      saveSession({ user: data.user, token: data.token }, remember);
      return data;
    })
    .finally(() => {
      setTimeout(() => inFlightExchanges.delete(code), 5000);
    });
  inFlightExchanges.set(code, promise);
  return promise;
}
