// SPRINT 4 - Account information.
// Displays read-only information about the signed-in user's account.

function formatAccountDate(value) {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Not available'
  }

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function AccountInformation({ account }) {
  return (
    <section className="myprofile-card">
      <div className="myprofile-section-heading">
        <h2>Account information</h2>
        <p>View information about your Kardex account.</p>
      </div>

      <dl className="myprofile-account-details">
        <div className="myprofile-account-row">
          <dt>Account name</dt>
          <dd>{account.name || 'Not available'}</dd>
        </div>

        <div className="myprofile-account-row">
          <dt>Account email</dt>
          <dd>{account.email || 'Not available'}</dd>
        </div>

        <div className="myprofile-account-row">
          <dt>Member since</dt>
          <dd>{formatAccountDate(account.createdAt)}</dd>
        </div>

        <div className="myprofile-account-row">
          <dt>Last sign-in</dt>
          <dd>{formatAccountDate(account.lastLoginAt)}</dd>
        </div>
      </dl>
    </section>
  )
}

export default AccountInformation