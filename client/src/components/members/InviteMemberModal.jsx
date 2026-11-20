
import { useEffect, useRef, useState } from 'react'

// ADDED: Descriptions for all available project roles.
const roleDescriptions = {
  Developer: 'Can create, update and work on project tasks.',
  Observer: 'Can view project progress without making changes.',
  Designer: 'Responsible for project design work.',
  'Senior Developer': 'Responsible for advanced development tasks and technical guidance.',
  'Junior Developer': 'Responsible for development tasks with team guidance.',
  'UI Designer': 'Responsible for designing user interfaces.',
  Tester: 'Responsible for testing features and reporting issues.',
  'Project Manager': 'Responsible for coordinating project activities and progress.',
}

function InviteMemberModal({ onClose, onInvite, error }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('Developer')

  const emailInputRef = useRef(null)
  const dialogRef = useRef(null)

  // Focus the email field when the modal opens.
  // Return focus to the previous element when it closes.
  useEffect(() => {
    const previousFocus = document.activeElement

    emailInputRef.current?.focus()

    return () => {
      previousFocus?.focus()
    }
  }, [])

  // Send the form data to the parent Members component.
  function handleSubmit(event) {
    event.preventDefault()

    const invitation = {
      email: email.trim().toLowerCase(),
      role,
    }

    if (!invitation.email) return

    onInvite(invitation)
  }

  // Close with Escape and keep keyboard focus inside the modal.
  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key !== 'Tab') return

    const elements = dialogRef.current?.querySelectorAll(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled)'
    )

    if (!elements?.length) return

    const first = elements[0]
    const last = elements[elements.length - 1]

    if (event.shiftKey && document.activeElement === first) {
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

  const inputStyles =
    'block h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition focus:border-green-700 focus:ring-2 focus:ring-green-100'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        aria-describedby="invite-description"
        onKeyDown={handleKeyDown}
        className="w-full max-w-[460px] max-h-[90vh] overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 text-left shadow-xl"
      >
        {/* Modal header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="invite-title"
              className="!m-0 !text-[21px] !font-semibold !leading-7 !tracking-tight !text-gray-950"
            >
              Invite member
            </h2>

            <p
              id="invite-description"
              className="!mt-1.5 text-[13px] leading-5 text-gray-500"
            >
              Invite someone to collaborate on this project.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invitation form"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-green-700"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="h-4 w-4"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Invitation form */}
        <form onSubmit={handleSubmit} className="mt-6">
          {/* Email field */}
          <div>
            <label
              htmlFor="invite-email"
              className="mb-1.5 block text-[13px] font-medium text-gray-800"
            >
              Email address
            </label>

            <input
              ref={emailInputRef}
              id="invite-email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              placeholder="colleague@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'invite-error' : undefined}
              className={inputStyles}
            />
          </div>

          {/* Role selection */}
          <div className="mt-5">
            <label
              htmlFor="invite-role"
              className="mb-1.5 block text-[13px] font-medium text-gray-800"
            >
              Project role
            </label>

            <select
              id="invite-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={inputStyles}
            >
              <option value="Developer">Developer</option>
              <option value="Observer">Observer</option>

              {/* ADDED: Six new project roles */}
              <option value="Designer">Designer</option>
              <option value="Senior Developer">Senior Developer</option>
              <option value="Junior Developer">Junior Developer</option>
              <option value="UI Designer">UI Designer</option>
              <option value="Tester">Tester</option>
              <option value="Project Manager">Project Manager</option>
            </select>

            {/* UPDATED: Description changes based on selected role */}
            <p className="mt-2 text-xs leading-[18px] text-gray-500">
              {roleDescriptions[role]}
            </p>
          </div>

          {/* Error message */}
          {error && (
            <p
              id="invite-error"
              role="alert"
              className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
            >
              {error}
            </p>
          )}

          {/* Footer actions */}
          <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-gray-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-[13px] font-medium text-gray-700 transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center rounded-md bg-green-800 px-5 text-[13px] font-semibold text-white transition hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
            >
              Send invitation
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default InviteMemberModal
