import { useEffect, useRef } from "react";
import { getSession } from "../api/auth";
import { fetchMentions } from "../api/dashboard";
import { getSeenMentionIds, markMentionsSeen } from "../utils/mentionAlerts";
import { showToast } from "../utils/toast";

// Same cadence ForYouSection.jsx and RecentActivity.jsx already poll
// /api/dashboard/* on — this app has no websocket/push layer, so a mention
// left from a *different* browser session never fires a window event here;
// polling is what eventually notices it.
const POLL_INTERVAL_MS = 20000;

/**
 * Sprint 5 #7, requirement (b): fires a toast the moment a new @-mention
 * shows up, wherever the signed-in user currently is in the app — not just
 * while they happen to have the dashboard's "Mentions" tab open. Renders
 * nothing itself; mount it once, near the app root (alongside <ToastHost />
 * in App.jsx), so it keeps polling regardless of which page is showing.
 *
 * "New" is tracked the same way utils/assignedTaskAlerts.js tracks "new task
 * assigned": an id set, re-read and re-written on every poll rather than
 * frozen once per mount, and scoped per signed-in account so switching
 * accounts in the same browser (Header's "Switch user") can't let one
 * account's baseline leak into another's.
 */
export default function MentionToastWatcher() {
  const seenIdsRef = useRef(null);
  const seenIdsEmailRef = useRef(null);
  // Discards the result of any poll a later poll has since superseded —
  // without it, two overlapping in-flight requests (StrictMode's dev-only
  // double-invoke, or a 'commentschange' event landing right next to a
  // timer tick) could let the slower one "mark seen" over a faster one's
  // more current baseline, or double-toast the same mention.
  const requestSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      const email = getSession()?.user?.email;
      if (!email) return; // signed out (or on the login/signup screen) — nothing to watch

      const seq = ++requestSeqRef.current;
      let mentions;
      try {
        mentions = await fetchMentions(50);
      } catch {
        return; // transient network/API error — next tick tries again
      }
      if (cancelled || seq !== requestSeqRef.current) return;

      if (seenIdsEmailRef.current !== email) {
        // Switched accounts since the last poll — this tab's in-memory
        // cache belongs to a different account now, so fall through to
        // this account's own stored baseline rather than reusing the
        // other one's (the exact bug assignedTaskAlerts.js's per-account
        // scoping fixed for the "Assigned to me" badge).
        seenIdsRef.current = null;
        seenIdsEmailRef.current = email;
      }

      const currentIds = mentions.map((mention) => mention.id);
      const baseline = seenIdsRef.current ?? getSeenMentionIds(email);
      // No baseline at all — this account has never been checked on this
      // browser before — so seed from this fetch rather than toasting
      // every mention that already existed the moment someone signs in.
      if (baseline) {
        mentions
          .filter((mention) => !baseline.has(mention.id))
          // Oldest first, so if several arrived between polls they toast in
          // the order they actually happened.
          .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
          .forEach((mention) => {
            showToast(`${mention.authorName} mentioned you in "${mention.taskTitle}"`, "info");
          });
      }

      seenIdsRef.current = new Set(currentIds);
      markMentionsSeen(currentIds, email);
    }

    poll();
    const intervalId = window.setInterval(poll, POLL_INTERVAL_MS);
    // A mention is left by posting a task comment, which already dispatches
    // 'commentschange' — react to it immediately rather than waiting out
    // the rest of the poll interval when it happens in this same tab.
    window.addEventListener("commentschange", poll);
    // Switching accounts (Header's "Switch user") needs an immediate
    // re-check against the new account's own baseline, not a stale one.
    window.addEventListener("sessionchange", poll);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("commentschange", poll);
      window.removeEventListener("sessionchange", poll);
    };
  }, []);

  return null;
}