import { BellIcon } from './dashboardIcons';

/**
 * Pending-invitations pill — a compact, dismissible indicator meant to sit
 * inline in the welcome strip rather than as its own full-width row.
 * Renders a bell icon + count as a <button> (not an <a href="#">, since a
 * dead href is an accessibility anti-pattern) that triggers onReviewClick,
 * a vertical divider, and a separate dismiss <button> that triggers
 * onDismissClick to hide the pill without actioning the invitations.
 */
export default function InvitationsBar({ invitationCount, onReviewClick, onDismissClick }) {
  return (
    <div
      // Lets MentionNotice.jsx measure this pill's actual on-screen
      // position (via getBoundingClientRect) so its own notice can sit
      // flush beneath it at any viewport width — WelcomeStrip.jsx wraps
      // at narrower widths, moving this pill well below the header, so a
      // fixed pixel guess alone can't track it everywhere.
      data-invitations-pill=""
      style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8, padding: '9px 10px 9px 16px', whiteSpace: 'nowrap', flex: 'none' }}
    >
      <button
        type="button"
        onClick={onReviewClick}
        aria-label={`Review your ${invitationCount} pending invitations`}
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28, fontSize: 13, fontWeight: 700, color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', borderRadius: 4 }}
      >
        <BellIcon />
        {invitationCount} pending invitations
      </button>
      <span aria-hidden="true" style={{ width: 1, height: 16, background: 'var(--accent-bg)', flex: 'none' }} />
      <button
        type="button"
        onClick={onDismissClick}
        aria-label="Dismiss invitations notice"
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 28, minHeight: 28, border: 'none', background: 'none', color: 'var(--accent)', cursor: 'pointer', padding: 0, borderRadius: 4, flex: 'none' }}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}