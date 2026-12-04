// client/src/components/members/InviteMemberModal.jsx
// SPRINT 3 - Invite a new member to the selected project.
// Collect the invited user's email address.
// Display roles based on the current user's permissions.
// Validate the form before submitting the invitation.
// Explain automatic invitations and private invitation links.
// Display errors returned by the backend.
// Support keyboard navigation inside the dialog.

import { useEffect, useRef, useState } from 'react'

// Explain the available project roles.
const roleDescriptions = {
  Member: 'Standard project member.',
  Developer: 'Works on development tasks.',
  Observer: 'Views project information.',
  Designer: 'Works on project design tasks.',
  'Senior Developer': 'Handles advanced development tasks.',
  'Junior Developer': 'Supports project development tasks.',
  'UI Designer': 'Works on the user interface.',
  Tester: 'Tests features and reports issues.',
  'Project Manager': 'Manages project activities and members.',
}

function InviteMemberModal({
  onClose,
  onInvite,
  error,
  allowedRoles = [],
  saving = false,
}) {
  // Store the form values.
  const [email, setEmail] = useState('')

  // Select a default role from the permitted roles.
  const [role, setRole] = useState(
    allowedRoles.includes('Developer')
      ? 'Developer'
      : allowedRoles[0] || ''
  )

  const dialogRef = useRef(null)
  const emailRef = useRef(null)

  // Make sure the selected role is still permitted.
  const selectedRole = allowedRoles.includes(role)
    ? role
    : allowedRoles[0] || ''

  // Focus the email field when the dialog opens.
  useEffect(() => {
    const previousFocus = document.activeElement

    emailRef.current?.focus()

    // Restore focus when the dialog closes.
    return () => {
      previousFocus?.focus?.()
    }
  }, [])

  // Handle keyboard navigation inside the dialog.
  function handleKeyDown(event) {
    // Close the dialog using Escape.
    if (event.key === 'Escape' && !saving) {
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key !== 'Tab') return

    // Find the available keyboard controls.
    const elements = dialogRef.current?.querySelectorAll(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled)'
    )

    if (!elements?.length) return

    const first = elements[0]
    const last = elements[elements.length - 1]

    // Keep keyboard focus inside the dialog.
    if (
      event.shiftKey &&
      document.activeElement === first
    ) {
      event.preventDefault()
      last.focus()
    } else if (
      !event.shiftKey &&
      document.activeElement === last
    ) {
      event.preventDefault()
      first.focus()
    }
  }

  // Submit the invitation through Members.jsx.
  function handleSubmit(event) {
    event.preventDefault()

    // Prevent repeated submissions.
    if (saving) return

    // Do not submit an empty email or restricted role.
    if (
      !email.trim() ||
      !allowedRoles.includes(selectedRole)
    ) {
      return
    }

    // Normalise the email before sending it.
    onInvite({
      email: email.trim().toLowerCase(),
      role: selectedRole,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-member-title"
        onKeyDown={handleKeyDown}
        className="kardex-invite-modal max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]"
      >
        {/* Invitation dialog heading */}
        <h2
          id="invite-member-title"
          className="!m-0 !text-xl !font-semibold text-[var(--text-h)]"
        >
          Invite member
        </h2>

        <p className="mt-2 text-sm text-[var(--text)]">
          Invite someone to collaborate on this project.
        </p>

        {/* Invitation form */}
        <form onSubmit={handleSubmit} className="mt-5">

          {/* Email address of the invited user */}
          <label
            htmlFor="invite-email"
            className="mb-2 block text-sm font-medium text-[var(--text-h)]"
          >
            Email address
          </label>

          <input
            ref={emailRef}
            id="invite-email"
            type="email"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            placeholder="Enter email address"
            autoComplete="email"
            required
            disabled={saving}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)]"
          />

          {/* Project role selection */}
          <label
            htmlFor="invite-role"
            className="mb-2 mt-5 block text-sm font-medium text-[var(--text-h)]"
          >
            Project role
          </label>

          <select
            id="invite-role"
            value={selectedRole}
            onChange={(event) =>
              setRole(event.target.value)
            }
            disabled={saving || !allowedRoles.length}
            required
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-3 text-sm text-[var(--text-h)]"
          >
            {/* Only display roles permitted by the parent page */}
            {allowedRoles.map((availableRole) => (
              <option
                key={availableRole}
                value={availableRole}
              >
                {availableRole}
              </option>
            ))}
          </select>

          {/* Explain the selected role */}
          {selectedRole && (
            <p className="mt-2 text-xs text-[var(--text)]">
              {roleDescriptions[selectedRole]}
            </p>
          )}

          {/* SPRINT 3 - Invitation information */}
          <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <p className="text-xs text-[var(--text)]">
              The recipient can accept the invitation from their
              Invitations page or use a private invitation link.
            </p>
          </div>

          {/* Display invitation errors */}
          {error && (
            <p
              role="alert"
              className="mt-3 text-sm text-[var(--danger)]"
            >
              {error}
            </p>
          )}

          {/* Display a message if no roles are available */}
          {!allowedRoles.length && (
            <p
              role="alert"
              className="mt-3 text-sm text-[var(--danger)]"
            >
              You do not have permission to assign a role.
            </p>
          )}

          {/* Cancel or create the invitation */}
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)]"
            >
              Cancel
            </button>

            {/* Disable submission while the request is running */}
            <button
              type="submit"
              disabled={
                saving ||
                !email.trim() ||
                !selectedRole
              }
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? 'Creating invitation...'
                : 'Invite member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default InviteMemberModal