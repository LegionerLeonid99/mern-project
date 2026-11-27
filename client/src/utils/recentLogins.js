// Client-only recent logins helper (stored in browser localStorage, never fetched from server).
// Pure functions take a Storage-like object so they can be unit-tested in Node without a DOM.

export const RECENT_LOGINS_KEY = 'g10.recentLogins';
export const MAX_RECENT_LOGINS = 5;

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function sanitizeRecentUser(entry) {
  const email = normalizeEmail(entry?.email);
  if (!email) return null;
  return {
    id: String(entry?.id || entry?._id || email),
    name: String(entry?.name || email).trim() || email,
    email,
    lastLoginAt: entry?.lastLoginAt || null,
  };
}

export function readRecentLogins(storage, limit = MAX_RECENT_LOGINS) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_LOGINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const clean = [];
    for (const item of parsed) {
      const sanitized = sanitizeRecentUser(item);
      if (!sanitized || seen.has(sanitized.email)) continue;
      seen.add(sanitized.email);
      clean.push(sanitized);
      if (clean.length >= limit) break;
    }
    return clean;
  } catch {
    return [];
  }
}

export function recordRecentLogin(user, storage) {
  if (!storage) return [];
  const nextEntry = sanitizeRecentUser({
    id: user?.id || user?._id || user?.email,
    name: user?.name || user?.email,
    email: user?.email,
    lastLoginAt: user?.lastLoginAt || new Date().toISOString(),
  });
  if (!nextEntry) return readRecentLogins(storage);

  const existing = readRecentLogins(storage, MAX_RECENT_LOGINS * 2).filter(
    (entry) => entry.email !== nextEntry.email
  );
  const updated = [nextEntry, ...existing].slice(0, MAX_RECENT_LOGINS);
  try {
    storage.setItem(RECENT_LOGINS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors (private mode, quota)
  }
  return updated;
}

export function removeRecentLoginByEmail(email, storage) {
  if (!storage) return [];
  const normalized = normalizeEmail(email);
  if (!normalized) return readRecentLogins(storage);
  const updated = readRecentLogins(storage, MAX_RECENT_LOGINS).filter(
    (entry) => entry.email !== normalized
  );
  try {
    if (updated.length === 0) storage.removeItem(RECENT_LOGINS_KEY);
    else storage.setItem(RECENT_LOGINS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
  return updated;
}

export function mergeClientRecentUsers(recentList = [], savedAccounts = [], limit = MAX_RECENT_LOGINS) {
  const seen = new Set();
  const merged = [];

  for (const item of recentList) {
    const sanitized = sanitizeRecentUser(item);
    if (!sanitized || seen.has(sanitized.email)) continue;
    seen.add(sanitized.email);
    merged.push(sanitized);
    if (merged.length >= limit) return merged;
  }

  for (const acct of savedAccounts) {
    const sanitized = sanitizeRecentUser(acct?.user);
    if (!sanitized || seen.has(sanitized.email)) continue;
    seen.add(sanitized.email);
    merged.push(sanitized);
    if (merged.length >= limit) return merged;
  }

  return merged;
}
