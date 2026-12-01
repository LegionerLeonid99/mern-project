import { useCallback, useEffect, useRef, useState } from "react";
import { getSession } from "../api/auth";
import { fetchMentions } from "../api/dashboard";
import { getOpenedMentionIds, seedMentionOpenedBaseline } from "../utils/mentionAlerts";
import { MessageIcon } from "./dashboard/dashboardIcons";
import { DASHBOARD_COLORS } from "./dashboard/dashboardColors";

// Same cadence ForYouSection.jsx and RecentActivity.jsx already poll
// /api/dashboard/* on — this app has no websocket/push layer, so a mention
// left from a *different* browser session never fires a window event here;
// polling is what eventually notices it.
const POLL_INTERVAL_MS = 20000;
// Fetch well past the 4 rows ForYouSection's "Mentions" tab displays, so
// the count reflects every unopened mention, not just whichever ones are
// currently visible in that tab.
const MAX_MENTIONS_FETCH = 50;
// Same blue already used for mention rows/icons/badges on the dashboard
// (ForYouSection.jsx's BLUE_BG) — reused here so this notice's blue is
// identical, not a close-but-different shade.
const MENTION_BLUE = DASHBOARD_COLORS.accentBluePurpleMention;
const MENTION_BLUE_BG = "rgba(51,79,215,0.1)";

/**
 * Sprint 5 #7, requirement (b): a persistent "N new mentions" notice,
 * styled as a small pill matching the dashboard's "pending invitations"
 * notice (InvitationsBar.jsx — same padding, a leading icon, a divider,
 * the same × button) but blue with the mention/comment icon instead of
 * green with a checkmark, so the two read as two different kinds of
 * notice when they're stacked together rather than near-identical pills.
 * Mounted once, near the app root (alongside <ToastHost /> in App.jsx),
 * so it shows wherever the signed-in user currently is, not just while
 * the dashboard's own "Mentions" tab happens to be open.
 *
 * This used to be a one-shot popup toast (fired via utils/toast.js,
 * rendered by ToastHost.jsx) — removed, because a toast only lives in
 * ToastHost's React state, so a page refresh silently cleared it even
 * while the mention it represented was still genuinely unread. This
 * component instead recomputes its unread count fresh on every
 * mount/poll from utils/mentionAlerts.js's persistent "opened" tracking
 * — the same source of truth already backing the per-row "New" pill and
 * the dashboard's unread-mentions tab badge (see ForYouSection.jsx) — so
 * it survives a refresh for as long as a mention stays unopened, and
 * disappears the moment one actually is (TaskRow's onOpen →
 * markMentionOpened), on whichever tab/page notices that next.
 *
 * Dismissing (×) only hides the notice for this page view — it does not
 * mark anything as opened — so if mentions are still unread it comes
 * back on the next refresh or poll, exactly like InvitationsBar's own
 * dismiss behaviour. A newly-arrived mention (the count rising) also
 * un-dismisses it, so dismissing once can't silently suppress every
 * mention for the rest of the session.
 *
 * Fixed `top` offset: approximates sitting just under where the
 * dashboard's "pending invitations" pill renders (WelcomeStrip.jsx, top
 * of the page, right-aligned) so the two stack visually on #home. It's a
 * plain pixel guess based on the header's and welcome strip's normal
 * height, not a measurement of that pill's actual position — on a very
 * narrow viewport (where both the header and the welcome strip wrap onto
 * extra lines) it can sit a little high or low rather than flush beneath
 * it.
 */
export default function MentionNotice() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const openedRef = useRef(undefined);
  const openedEmailRef = useRef(undefined);
  const lastCountRef = useRef(0);
  // Discards the result of any poll a later poll has since superseded —
  // without it, two overlapping in-flight requests (StrictMode's dev-only
  // double-invoke, or a 'commentschange' event landing right next to a
  // timer tick) could let a stale call's baseline overwrite a more
  // current one's.
  const requestSeqRef = useRef(0);

  const poll = useCallback(() => {
    const seq = ++requestSeqRef.current;
    const email = getSession()?.user?.email;
    // No session (signed out, or on the login/signup screen) — resolve to
    // an empty fetch rather than returning early, so the "clear the
    // count" write stays inside the .then() below alongside every other
    // state update, instead of a synchronous setState sitting directly in
    // this function's own body (which React's set-state-in-effect lint
    // rule flags when this function is called straight from useEffect).
    const request = email ? fetchMentions(MAX_MENTIONS_FETCH) : Promise.resolve([]);

    request
      .then((entries) => {
        if (seq !== requestSeqRef.current) return;

        if (!email) {
          setUnreadCount(0);
          return;
        }

        if (openedEmailRef.current !== email) {
          // Switched accounts since the last poll (Header's "Switch
          // user") — this tab's in-memory cache belongs to a different
          // account now, so fall through to this account's own stored
          // baseline rather than reusing the other one's.
          openedRef.current = undefined;
          openedEmailRef.current = email;
        }

        const ids = entries.map((entry) => entry.id);
        const cachedBaseline = openedRef.current;
        const storedBaseline = cachedBaseline ?? getOpenedMentionIds(email);
        let baseline = storedBaseline;
        if (!baseline) {
          // First-ever check for this account on this browser — seed from
          // this fetch rather than flagging every existing mention "new".
          baseline = new Set(ids);
          seedMentionOpenedBaseline(ids, email);
        }

        setUnreadCount(ids.filter((id) => !baseline.has(id)).length);
        openedRef.current = baseline;
      })
      .catch(() => {
        // transient network/API error — next tick tries again; leave the
        // count as it was rather than flashing it to 0
      });
  }, []);

  useEffect(() => {
    poll();
    const intervalId = window.setInterval(poll, POLL_INTERVAL_MS);
    // Posting a comment already dispatches 'commentschange' — react to it
    // immediately rather than waiting out the rest of the poll interval
    // when it happens in this same tab.
    window.addEventListener("commentschange", poll);
    // Switching accounts needs an immediate re-check against the new
    // account's own baseline, not a stale one.
    window.addEventListener("sessionchange", poll);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("commentschange", poll);
      window.removeEventListener("sessionchange", poll);
    };
  }, [poll]);

  useEffect(() => {
    if (unreadCount > lastCountRef.current) setDismissed(false);
    lastCountRef.current = unreadCount;
  }, [unreadCount]);

  if (unreadCount === 0 || dismissed) return null;

  const label = `${unreadCount} new ${unreadCount === 1 ? "mention" : "mentions"}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 z-50 sm:right-6"
      style={{
        top: 142,
        display: "flex",
        alignItems: "center",
        gap: 8,
        background: MENTION_BLUE_BG,
        border: `1px solid ${MENTION_BLUE}`,
        borderRadius: 8,
        padding: "9px 10px 9px 16px",
        whiteSpace: "nowrap",
        maxWidth: "calc(100vw - 2rem)",
      }}
    >
      <button
        type="button"
        onClick={() => {
          window.location.hash = "#home";
        }}
        aria-label={`${label} — go to your dashboard`}
        style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: MENTION_BLUE, background: "none", border: "none", cursor: "pointer", padding: 0 }}
      >
        <MessageIcon size={15} color={MENTION_BLUE} />
        {label}
      </button>
      <span aria-hidden="true" style={{ width: 1, height: 16, background: MENTION_BLUE_BG, flex: "none" }} />
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss mentions notice"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, border: "none", background: "none", color: MENTION_BLUE, cursor: "pointer", padding: 0, flex: "none" }}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}