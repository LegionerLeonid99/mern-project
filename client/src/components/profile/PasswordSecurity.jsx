
// SPRINT 5 - Password management and account security.
// Allows signed-in users to change their account password
// by confirming their current password.
//
// Password changes are securely validated by the backend
// and stored as hashed passwords in MongoDB.
//
// Email verification is not required for this process.

import { useState } from 'react'
import { changePassword } from '../../api/profile'

export default function PasswordSecurity({ onPasswordChanged }) {
  // SPRINT 5 - Password form state.
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // SPRINT 5 - Password visibility controls.
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // SPRINT 5 - Form feedback and loading state.
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)

  // SPRINT 5 - Validate and submit the password change.
  async function handlePasswordChange(event) {
    event.preventDefault()

    if (saving || success) return

    setError('')
    setSuccess('')

    // Ensure all required fields are completed.
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please complete all password fields.')
      return
    }

    // Maintain the existing password requirements.
    if (newPassword.length < 8) {
      setError('Your new password must be at least 8 characters.')
      return
    }

    // Prevent passwords exceeding bcrypt's supported length.
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('Your new password must not exceed 72 bytes.')
      return
    }

    // Prevent users from reusing their current password.
    if (currentPassword === newPassword) {
      setError(
        'Your new password must be different from your current password.'
      )
      return
    }

    // Ensure the new password and confirmation match.
    if (newPassword !== confirmPassword) {
      setError('Your new passwords do not match.')
      return
    }

    setSaving(true)

    let result

    try {
      // Send the password change request to the secure backend.
      // The backend verifies the current password before saving.
      result = await changePassword(
        currentPassword,
        newPassword,
        confirmPassword
      )

      // Clear sensitive password information after success.
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')

      setShowCurrentPassword(false)
      setShowNewPassword(false)
      setShowConfirmPassword(false)

      setSuccess(
        'Your password has been changed successfully. Please sign in again using your new password.'
      )
    } catch (err) {
      setError(
        err.message ||
          'Unable to change your password. Please try again.'
      )
    } finally {
      setSaving(false)
    }

    // Notify the parent page that a new sign-in is required.
    if (result?.requiresSignIn) {
      onPasswordChanged?.()
    }
  }

  return (
    <section
      className="password-security-card"
      aria-labelledby="password-security-heading"
    >
      {/* SPRINT 5 - Password security section heading. */}
      <div className="password-security-header">
        <h2 id="password-security-heading">
          Password &amp; Security
        </h2>

        <p>
          Manage your password and keep your account secure.
        </p>
      </div>

      <form
        className="password-security-form"
        onSubmit={handlePasswordChange}
        aria-busy={saving}
      >
        {/* SPRINT 5 - Current password verification. */}
        <div className="password-security-field">
          <label htmlFor="current-password">
            Current password
          </label>

          <div className="password-security-input-wrapper">
            <input
              id="current-password"
              name="currentPassword"
              type={showCurrentPassword ? 'text' : 'password'}
              value={currentPassword}
              onChange={(event) =>
                setCurrentPassword(event.target.value)
              }
              placeholder="Enter your current password"
              autoComplete="current-password"
              disabled={saving || Boolean(success)}
              required
            />

            <button
              type="button"
              className="password-visibility-button"
              onClick={() =>
                setShowCurrentPassword((previous) => !previous)
              }
              aria-label={
                showCurrentPassword
                  ? 'Hide current password'
                  : 'Show current password'
              }
              disabled={saving || Boolean(success)}
            >
              {showCurrentPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {/* SPRINT 5 - New password field. */}
        <div className="password-security-field">
          <label htmlFor="new-password">
            New password
          </label>

          <div className="password-security-input-wrapper">
            <input
              id="new-password"
              name="newPassword"
              type={showNewPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(event) =>
                setNewPassword(event.target.value)
              }
              placeholder="Enter your new password"
              autoComplete="new-password"
              aria-describedby="password-requirements"
              minLength={8}
              disabled={saving || Boolean(success)}
              required
            />

            <button
              type="button"
              className="password-visibility-button"
              onClick={() =>
                setShowNewPassword((previous) => !previous)
              }
              aria-label={
                showNewPassword
                  ? 'Hide new password'
                  : 'Show new password'
              }
              disabled={saving || Boolean(success)}
            >
              {showNewPassword ? 'Hide' : 'Show'}
            </button>
          </div>

          <small
            id="password-requirements"
            className="password-security-hint"
          >
            Your password must contain at least 8 characters.
          </small>
        </div>

        {/* SPRINT 5 - Confirm the new password. */}
        <div className="password-security-field">
          <label htmlFor="confirm-password">
            Confirm new password
          </label>

          <div className="password-security-input-wrapper">
            <input
              id="confirm-password"
              name="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              placeholder="Confirm your new password"
              autoComplete="new-password"
              disabled={saving || Boolean(success)}
              required
            />

            <button
              type="button"
              className="password-visibility-button"
              onClick={() =>
                setShowConfirmPassword((previous) => !previous)
              }
              aria-label={
                showConfirmPassword
                  ? 'Hide password confirmation'
                  : 'Show password confirmation'
              }
              disabled={saving || Boolean(success)}
            >
              {showConfirmPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {/* SPRINT 5 - Accessible error feedback. */}
        {error && (
          <div
            className="password-security-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {/* SPRINT 5 - Accessible success feedback. */}
        {success && (
          <div
            className="password-security-success"
            role="status"
          >
            {success}
          </div>
        )}

        {/* SPRINT 5 - Submit the password change. */}
        <div className="password-security-actions">
          <button
            type="submit"
            className="password-security-save-button"
            disabled={saving || Boolean(success)}
          >
            {saving ? 'Changing password...' : 'Change password'}
          </button>
        </div>

        {/* SPRINT 5 - Explain the account security requirements. */}
        <div className="password-security-notice">
          <strong>Account security</strong>

          <p>
            For your security, you must confirm your current
            password before changing it. You will need to sign
            in again after successfully changing your password.
          </p>
        </div>
      </form>
    </section>
  )
}
