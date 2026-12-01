// SPRINT 4 - Contact information settings.
// Displays the current email and lets the user change it
// by confirming their current password.

function ContactInformation({
  email,
  newEmail,
  errors = {},
  onEmailChange,
  currentPassword,
  onPasswordChange,
}) {
  return (
    <section className="myprofile-card">
      <div className="myprofile-section-heading">
        <h2>Contact information</h2>
        <p>Manage the email address associated with your account.</p>
      </div>

      <div className="myprofile-form-grid">
        <div className="myprofile-field">
          <label htmlFor="myprofile-current-email">
            Current email address
          </label>

          <input
            id="myprofile-current-email"
            type="email"
            value={email || ''}
            aria-describedby="myprofile-current-email-help"
            readOnly
          />

          <p id="myprofile-current-email-help" className="myprofile-help">
            Your current account email address.
          </p>
        </div>

        <div className="myprofile-field">
          <label htmlFor="myprofile-new-email">
            New email address
          </label>

          <input
            id="myprofile-new-email"
            type="email"
            value={newEmail}
            onChange={(event) =>
              onEmailChange(event.target.value)
            }
            placeholder="Enter a new email address"
            autoComplete="email"
            maxLength={254}
            aria-invalid={errors.newEmail ? 'true' : undefined}
            aria-describedby={errors.newEmail ? 'myprofile-new-email-error myprofile-new-email-help' : 'myprofile-new-email-help'}
          />

          <p id="myprofile-new-email-help" className="myprofile-help">
            Leave empty if you do not wish to change your email.
          </p>
          {errors.newEmail && (
            <p id="myprofile-new-email-error" role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
              {errors.newEmail}
            </p>
          )}
        </div>

        {/* The password is only needed when changing the email. */}
        {newEmail.trim() && (
          <div className="myprofile-field myprofile-field-full">
            <label htmlFor="myprofile-email-password">
              Current password
            </label>

            <input
              id="myprofile-email-password"
              type="password"
              value={currentPassword}
              onChange={(event) =>
                onPasswordChange(event.target.value)
              }
              placeholder="Enter your current password"
              autoComplete="current-password"
              aria-required="true"
              aria-invalid={errors.currentPassword ? 'true' : undefined}
              aria-describedby={errors.currentPassword ? 'myprofile-email-password-error myprofile-email-password-help' : 'myprofile-email-password-help'}
            />

            <p id="myprofile-email-password-help" className="myprofile-help">
              Confirm your password to change your email address.
            </p>
            {errors.currentPassword && (
              <p id="myprofile-email-password-error" role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
                {errors.currentPassword}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="myprofile-notice">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <rect
            x="5"
            y="10"
            width="14"
            height="11"
            rx="2"
          />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          <path d="M12 14v3" />
        </svg>

        <div>
          <strong>Email security</strong>

          <p>
            Changing your email requires your current password.
            You will use the new address the next time you sign in.
          </p>
        </div>
      </div>
    </section>
  )
}

export default ContactInformation
