import { DASHBOARD_COLORS } from './dashboardColors';
import { BellIcon } from './dashboardIcons';

/**
 * Pending-invitations banner — covers the "Invitations" user story
 * (non-MVP). Shown as a single compact row rather than a pop-up or a
 * multi-row card: the invitation count already appears in the welcome
 * strip's status line, so this is just a way to act on it right here —
 * the full accept/decline detail lives on a dedicated Invitations page
 * that doesn't exist yet.
 *
 * Rendered as a <button> rather than an <a href="#">. The wireframe
 * uses "#" links throughout since it's a static prototype with nowhere
 * real to navigate to yet, but a dead href="#" is a known accessibility
 * anti-pattern in a real app (it's announced as a link to nowhere) —
 * a button with an onClick handler is the correct real-app equivalent
 * until this actually routes somewhere.
 */
export default function InvitationsBar({ invitationCount, projectNames, onReviewClick }) {
  return (
    <div style={{ margin: '0 clamp(20px, 4vw, 56px) 24px' }}>
      <button
        type="button"
        onClick={onReviewClick}
        aria-label={`Review your ${invitationCount} pending invitations: ${projectNames.join(' and ')}`}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, background: 'rgba(0,104,74,0.04)', border: '1px solid rgba(0,104,74,0.18)', borderLeft: `4px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '12px 16px', cursor: 'pointer' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <BellIcon />
          <span style={{ fontSize: 13.5, color: DASHBOARD_COLORS.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <span style={{ fontWeight: 700 }}>{invitationCount} pending invitations</span> · {projectNames.join(', ')}
          </span>
        </span>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen, flex: 'none' }}>Review →</span>
      </button>
    </div>
  );
}