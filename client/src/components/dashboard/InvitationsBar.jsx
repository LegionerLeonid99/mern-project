import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * Pending-invitations banner — covers the "Invitations" user story
 * (non-MVP). Shown as a single row rather than a list, since the team
 * decided this is a lightweight nudge, not a full inbox; "Review"
 * is where the user would go to actually act on individual invites.
 *
 * invitationCount and projectNames are hardcoded for now — there's no
 * backend route for invitations yet (see AGENTS.md), so this is just
 * the visual piece until that API exists.
 */
export default function InvitationsBar({ invitationCount, projectNames, onReviewClick }) {
  return (
    <div
      className="mx-6 flex items-center justify-between rounded-md border px-4 py-2 text-sm"
      style={{ borderColor: DASHBOARD_COLORS.accentGreen, backgroundColor: '#E9F5EE' }}
    >
      <span style={{ color: DASHBOARD_COLORS.textPrimary }}>
        {invitationCount} pending invitations · {projectNames.join(', ')}
      </span>

      <button
        type="button"
        onClick={onReviewClick}
        className="font-medium"
        style={{ color: DASHBOARD_COLORS.accentGreen }}
      >
        Review →
      </button>
    </div>
  );
}