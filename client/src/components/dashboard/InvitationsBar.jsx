import { BellIcon } from './dashboardIcons';

/**
 * Dismissible pill showing the pending-invitation count, shown inline in the welcome
 * strip. Both controls are <button>s (no dead href="#"): onReviewClick opens the
 * invitations and onDismissClick hides the pill without acting on them.
 */
export default function InvitationsBar({ invitationCount, onReviewClick, onDismissClick }) {
  return (
    <div
      className="flex flex-none items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] py-[9px] pr-2.5 pl-4"
    >
      <button
        type="button"
        onClick={onReviewClick}
        aria-label={`Review your ${invitationCount} pending invitations`}
        className="flex min-h-7 cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[13px] font-bold text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <BellIcon />
        {invitationCount} pending invitations
      </button>
      <span aria-hidden="true" className="h-4 w-px flex-none bg-[var(--accent-bg)]" />
      <button
        type="button"
        onClick={onDismissClick}
        aria-label="Dismiss invitations notice"
        className="flex min-h-7 min-w-7 flex-none cursor-pointer items-center justify-center rounded p-0 text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}