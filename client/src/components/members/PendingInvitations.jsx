/*
  PendingInvitations.jsx
  SPRINT 3 - Pending project invitations.

  Shows the invitations that haven't been accepted yet:
    - the recipient's email address
    - the assigned project role
    - the expiry date
    - a Pending or Expired badge
    - how many invitations are still active

  All the styling comes from Members.css (the kardex-pending-invitations
  classes), so it follows the light and dark theme. Don't swap these for
  fixed Tailwind colours like bg-white or text-gray-900, because they
  stay light in dark mode.

  Invitation data and permissions are managed by Members.jsx. It passes in:
    - invitations: the pending/expired invites for the project
    - displayRole: tidies up the role text
    - formatDate: turns the expiry date into a readable UK date
    - isActiveInvitation: says whether an invite is still valid
*/

function PendingInvitations({
  invitations = [],
  displayRole,
  formatDate,
  isActiveInvitation,
}) {
  // Hide the section when there are no invitations.
  if (invitations.length === 0) {
    return null
  }

  // Count invitations that are still active.
  const activeCount = invitations.filter(
    (invitation) => isActiveInvitation(invitation)
  ).length

  return (
    <section
      className="kardex-pending-invitations"
      aria-labelledby="pending-invitations-heading"
    >
      {/* Section heading and active invitation count */}
      <div className="pending-invitations-header">
        <h2 id="pending-invitations-heading">
          Pending invitations
        </h2>

        <span className="pending-invitations-count">
          {activeCount} active
        </span>
      </div>

      {/* Explain how outstanding invitations work */}
      <p className="pending-invitations-description">
        View invitations that have not been accepted.
        Expired invitations can be reissued through Invite member.
      </p>

      {/* List outstanding project invitations */}
      <ul className="pending-invitations-list">
        {invitations.map((invitation) => {
          // Check whether the invitation is still valid.
          const isActive = isActiveInvitation(invitation)

          return (
            <li
              key={invitation.email}
              className="pending-invitation-row"
            >
              <div className="pending-invitation-identity">
                {/* Decorative email icon */}
                <div
                  className="pending-invitation-icon"
                  aria-hidden="true"
                >
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </div>

                {/* Recipient details */}
                <div className="pending-invitation-details">
                  <p className="pending-invitation-email">
                    {invitation.email}
                  </p>

                  {/* Project role and invitation expiry.
                      Old invites have no expiry date, so they're
                      labelled as legacy. */}
                  <p className="pending-invitation-meta">
                    {displayRole(invitation.role)}
                    {' · '}
                    {invitation.expiresAt
                      ? `Expires ${formatDate(invitation.expiresAt)}`
                      : 'Legacy invitation'}
                  </p>
                </div>
              </div>

              {/* Pending or expired status badge */}
              <span
                className={`invitation-status ${
                  isActive
                    ? 'invitation-status-pending'
                    : 'invitation-status-expired'
                }`}
              >
                <span
                  className="invitation-status-dot"
                  aria-hidden="true"
                />

                {isActive ? 'Pending' : 'Expired'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Export the reusable invitation component.
export default PendingInvitations