// "New mention" toast baseline backing utils/mentions-watching (see
// components/MentionToastWatcher.jsx). Same shape and same lesson as
// assignedTaskAlerts.js's "New task assigned" badge: an id set rather than a
// plain timestamp (a comment can get edited without becoming a new mention,
// so a timestamp-only check would re-fire on an unrelated edit), scoped per
// signed-in account (its storage key embeds a lowercased email) rather than
// one key shared by the whole browser — testing by switching accounts in the
// same browser must not let one account's "seen" write clobber another's.
const STORAGE_PREFIX = "g10.mentionAlerts.seen.";

function keyFor(email) {
    return `${STORAGE_PREFIX}${String(email || "").trim().toLowerCase()}`;
}

/**
 * The set of comment ids (see dashboardRoutes.js's GET /mentions — each
 * mention's `id` is its comment's _id) this browser has already toasted for
 * this account, or `null` if this account has never been checked on this
 * browser before — callers treat `null` as "seed a baseline, don't toast
 * for anything already there" rather than flagging every existing mention
 * "new" the moment someone first signs in.
 * @param {string} email
 * @returns {Set<string>|null}
 */
export function getSeenMentionIds(email) {
    if (!email) return null;
    try {
        const raw = localStorage.getItem(keyFor(email));
        if (raw === null) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed) : null;
    } catch {
        return null;
    }
}

/**
 * Overwrites this account's seen-mention set. Pass the *full* current list
 * of mention ids (not just whichever ones just toasted), same reasoning as
 * assignedTaskAlerts.js's markAssignedTasksSeen: an older mention scrolling
 * back into range later must not look "new" again just because it briefly
 * dropped out of the fetched page.
 * @param {string[]} ids
 * @param {string} email
 */
export function markMentionsSeen(ids, email) {
    if (!email) return;
    try {
        localStorage.setItem(keyFor(email), JSON.stringify([...new Set(ids)]));
    } catch {
        // localStorage unavailable (private browsing, quota) — nothing
        // persists across reloads, but the in-memory baseline in
        // MentionToastWatcher still prevents re-toasting within this tab's
        // lifetime.
    }
}