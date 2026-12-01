// Client-only recent logins helper (stored in browser localStorage, never fetched from server).
// Pure functions take a Storage-like object so they can be unit-tested in Node without a DOM.

// SPRINT 4 - Profile picture integration.
// - Connect recent login accounts to saved profile pictures.
// - Reuse the existing account-specific profile cache.
export const RECENT_LOGINS_KEY = 'g10.recentLogins';
export const MAX_RECENT_LOGINS = 5;

// SPRINT 4 - Existing personal profile storage key.
// Matches the PROFILE_KEY defined in preferences.js.
const PROFILE_STORAGE_KEY = 'cm6311_user_profile';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// SPRINT 4 - Validate the saved profile picture format.
// Only accept supported image data URLs within the existing
// profile picture size restrictions.
function sanitizeProfilePicture(picture) {
  if (typeof picture !== 'string') return '';

  if (picture.length > 2796300) return '';

  const supportedFormat =
    /^data:image\/(?:jpeg|png|webp);base64,/i;

  return supportedFormat.test(picture)
    ? picture
    : '';
}

// SPRINT 4 - Retrieve the profile picture belonging to
// the selected recent login account.
//
// Use the account-specific profile cache so each account
// displays its own picture rather than the active user's picture.
//
// Return null when no cached picture information exists.
// Return an empty string when the user has removed their picture.
function readCachedProfilePicture(user, storage) {
  if (!user || !storage) return null;

  const email = normalizeEmail(user.email);
  const id = String(user.id || user._id || '');

  const storageKeys = [];

  if (email) {
    storageKeys.push(
      `${PROFILE_STORAGE_KEY}:${email}`
    );
  }

  if (id && id !== email) {
    storageKeys.push(
      `${PROFILE_STORAGE_KEY}:${id}`
    );
  }

  for (const key of storageKeys) {
    try {
      const raw = storage.getItem(key);

      if (!raw) continue;

      const profile = JSON.parse(raw);

      if (
        profile &&
        typeof profile.picture === 'string'
      ) {
        return sanitizeProfilePicture(
          profile.picture
        );
      }
    } catch {
      // Ignore unavailable or invalid cached profile information.
    }
  }

  return null;
}

function sanitizeRecentUser(entry) {
  const email = normalizeEmail(entry?.email);

  if (!email) return null;

  return {
    id: String(entry?.id || entry?._id || email),
    name: String(entry?.name || email).trim() || email,
    email,
    lastLoginAt: entry?.lastLoginAt || null,

    // SPRINT 4 - Include the account's profile picture
    // when preparing recent login information.
    picture: sanitizeProfilePicture(entry?.picture),
  };
}

export function readRecentLogins(
  storage,
  limit = MAX_RECENT_LOGINS
) {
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

      if (
        !sanitized ||
        seen.has(sanitized.email)
      ) continue;

      seen.add(sanitized.email);

      // SPRINT 4 - Retrieve the latest locally cached
      // profile picture for this specific account.
      //
      // An explicitly removed picture must remain empty
      // instead of displaying an older saved picture.
      const cachedPicture =
        readCachedProfilePicture(sanitized, storage);

      if (cachedPicture !== null) {
        sanitized.picture = cachedPicture;
      }

      clean.push(sanitized);

      if (clean.length >= limit) break;
    }

    return clean;
  } catch {
    return [];
  }
}

// SPRINT 4 - Store recent login metadata without duplicating
// profile picture data already held in the profile cache.
//
// This reduces unnecessary localStorage usage and prevents
// older picture copies from remaining in recent login records.
function prepareRecentLoginsForStorage(entries) {
  return entries.map((entry) => ({
    id: entry.id,
    name: entry.name,
    email: entry.email,
    lastLoginAt: entry.lastLoginAt,
  }));
}

export function recordRecentLogin(user, storage) {
  if (!storage) return [];

  const nextEntry = sanitizeRecentUser({
    id: user?.id || user?._id || user?.email,
    name: user?.name || user?.email,
    email: user?.email,
    lastLoginAt:
      user?.lastLoginAt || new Date().toISOString(),

    // SPRINT 4 - Include profile picture information
    // when it is available in the user's account data.
    picture: user?.picture,
  });

  if (!nextEntry) {
    return readRecentLogins(storage);
  }

  // SPRINT 4 - Use the saved personal profile picture
  // associated with the account being recorded.
  const cachedPicture =
    readCachedProfilePicture(nextEntry, storage);

  if (cachedPicture !== null) {
    nextEntry.picture = cachedPicture;
  }

  const existing = readRecentLogins(
    storage,
    MAX_RECENT_LOGINS * 2
  ).filter(
    (entry) =>
      entry.email !== nextEntry.email &&

      // SPRINT 4 - Avoid duplicate recent login accounts
      // when an existing user changes their email address.
      entry.id !== nextEntry.id
  );

  const updated = [
    nextEntry,
    ...existing,
  ].slice(0, MAX_RECENT_LOGINS);

  try {
    storage.setItem(
      RECENT_LOGINS_KEY,
      JSON.stringify(
        prepareRecentLoginsForStorage(updated)
      )
    );
  } catch {
    // ignore storage errors (private mode, quota)
  }

  return updated;
}

export function removeRecentLoginByEmail(
  email,
  storage
) {
  if (!storage) return [];

  const normalized = normalizeEmail(email);

  if (!normalized) {
    return readRecentLogins(storage);
  }

  const updated = readRecentLogins(
    storage,
    MAX_RECENT_LOGINS
  ).filter(
    (entry) => entry.email !== normalized
  );

  try {
    if (updated.length === 0) {
      storage.removeItem(RECENT_LOGINS_KEY);
    } else {
      // SPRINT 4 - Preserve recent login metadata
      // without duplicating cached profile pictures.
      storage.setItem(
        RECENT_LOGINS_KEY,
        JSON.stringify(
          prepareRecentLoginsForStorage(updated)
        )
      );
    }
  } catch {
    // ignore storage errors
  }

  return updated;
}

export function mergeClientRecentUsers(
  recentList = [],
  savedAccounts = [],
  limit = MAX_RECENT_LOGINS,

  // SPRINT 4 - Optional storage parameter for retrieving
  // account-specific profile pictures.
  // Existing callers remain compatible.
  storage = null
) {
  const seen = new Set();
  const merged = [];

  for (const item of recentList) {
    const sanitized = sanitizeRecentUser(item);

    if (
      !sanitized ||
      seen.has(sanitized.email)
    ) continue;

    // SPRINT 4 - Retrieve the account's cached picture
    // when profile storage is available.
    const cachedPicture =
      readCachedProfilePicture(sanitized, storage);

    if (cachedPicture !== null) {
      sanitized.picture = cachedPicture;
    }

    seen.add(sanitized.email);
    merged.push(sanitized);

    if (merged.length >= limit) {
      return merged;
    }
  }

  for (const acct of savedAccounts) {
    const sanitized = sanitizeRecentUser(acct?.user);

    if (
      !sanitized ||
      seen.has(sanitized.email)
    ) continue;

    // SPRINT 4 - Retrieve the saved account's own
    // profile picture when merging account information.
    const cachedPicture =
      readCachedProfilePicture(sanitized, storage);

    if (cachedPicture !== null) {
      sanitized.picture = cachedPicture;
    }

    seen.add(sanitized.email);
    merged.push(sanitized);

    if (merged.length >= limit) {
      return merged;
    }
  }

  return merged;
}
