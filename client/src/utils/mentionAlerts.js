// One id set, scoped per signed-in account (storage key embeds a
// lowercased email, same lesson as assignedTaskAlerts.js — switching
// accounts in the same browser must not let one account's write clobber
// another's) and an id set rather than a plain timestamp (a comment can
// get edited without becoming a new mention, so a timestamp-only check
// would re-fire on an unrelated edit).
//
// "opened" (OPENED_PREFIX): has this specific mention actually been
// opened (its comment viewed on the task)? Only grows one id at a time,
// via markMentionOpened — never bulk-overwritten on a poll — plus a
// first-ever-visit seed so nothing that predates this feature shows as
// "new". Backs the "New" pill on Mentions rows, the dashboard's
// unread-mentions tab badge, and the fixed "N new mentions" notice (see
// ForYouSection.jsx and MentionNotice.jsx) — one source of truth for
// "unread" everywhere it's shown, so dismissing the notice without
// opening a mention never clears its pill/badge, and opening a mention
// anywhere clears all three.
//
// There used to be a second, separate "toasted" id set here (has a toast
// already fired for this mention?), used only by a one-shot popup toast
// per new mention. That toast lived purely in React state, so a page
// refresh silently wiped it even while the mention was still genuinely
// unread — the opposite of what a persistent notice needs. It's been
// replaced by MentionNotice.jsx's single aggregate "N new mentions" pill,
// which is computed from this same "opened" tracking on every mount, so
// it naturally survives a refresh for as long as the mention stays
// unopened — removing the need for a separate toasted/already-popped set.
const OPENED_PREFIX = "g10.mentionAlerts.opened.";

function keyFor(prefix, email) {
    return `${prefix}${String(email || "").trim().toLowerCase()}`;
}

/**
 * The set of mention (comment) ids this browser has already acknowledged
 * — actually opened — for this account, or `null` if this account has
 * never been checked for this before on this browser. `null` tells the
 * caller to seed a baseline (see seedMentionOpenedBaseline) rather than
 * flagging every existing mention "new" the first time someone checks.
 * @param {string} email
 * @returns {Set<string>|null}
 */
export function getOpenedMentionIds(email) {
    if (!email) return null;
    try {
        const raw = localStorage.getItem(keyFor(OPENED_PREFIX, email));
        if (raw === null) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed) : null;
    } catch {
        return null;
    }
}

/**
 * First-ever-visit seed only — call with the full current list of mention
 * ids ONLY when getOpenedMentionIds returned `null`. Never call this on an
 * ordinary poll/reload: that would silently acknowledge every mention
 * that hasn't actually been opened yet.
 * @param {string[]} ids
 * @param {string} email
 */
export function seedMentionOpenedBaseline(ids, email) {
    if (!email) return;
    try {
        localStorage.setItem(keyFor(OPENED_PREFIX, email), JSON.stringify([...new Set(ids)]));
    } catch {
        // localStorage unavailable — see above.
    }
}

/**
 * Acknowledges exactly one mention — call this the moment its comment is
 * actually opened on the task (see TaskRow's onOpen, wired up in
 * ForYouSection.jsx). Merges into whatever's already stored rather than
 * overwriting it, so acknowledging one mention never un-acknowledges
 * another.
 * @param {string} id
 * @param {string} email
 */
export function markMentionOpened(id, email) {
    if (!email) return;
    try {
        const existing = getOpenedMentionIds(email) ?? new Set();
        existing.add(id);
        localStorage.setItem(keyFor(OPENED_PREFIX, email), JSON.stringify([...existing]));
    } catch {
        // localStorage unavailable — see above.
    }
}