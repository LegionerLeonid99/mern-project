
import { useEffect, useRef, useState } from 'react'

function InviteMemberModal({
  onClose,
  onInvite,
  error,
}) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('Developer')

  const emailInputRef = useRef(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    const previousFocus = document.activeElement

    emailInputRef.current?.focus()

    return () => {
      previousFocus?.focus()
    }
  }, [])

  function handleSubmit(event) {
    event.preventDefault()

    const invitation = {
      email: email.trim().toLowerCase(),
      role,
    }

    if (!invitation.email) return

    onInvite(invitation)
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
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
    'w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-left text-sm text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        aria-describedby="invite-description"
        onKeyDown={handleKeyDown}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 text-left shadow-xl"
      >
        <div className="mb-2 flex items-center justify-between gap-4">
          <h2
            id="invite-title"
            className="text-xl font-bold text-green-900"
          >
            Invite Member
          </h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invitation form"
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
          >
            ✕
          </button>
        </div>

        <p
          id="invite-description"
          className="mb-6 text-left text-sm text-gray-600"
        >
          Invite someone to collaborate on this project.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="invite-email"
              className="mb-2 block text-left text-sm font-medium text-gray-700"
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

          <div>
            <label
              htmlFor="invite-role"
              className="mb-2 block text-left text-sm font-medium text-gray-700"
            >
              Project role
            </label>

            <select
              id="invite-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={inputStyles}
            >
              <option value="Admin">Admin</option>
              <option value="Developer">Developer</option>
              <option value="Observer">Observer</option>
            </select>

            <p className="mt-2 text-left text-xs text-gray-500">
              {role === 'Admin'
                ? 'Admins can manage project settings and members.'
                : role === 'Developer'
                  ? 'Developers can work on tasks, milestones and AI features.'
                  : 'Observers can view project progress without editing.'}
            </p>
          </div>

          {error && (
            <p
              id="invite-error"
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-left text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-gray-100 pt-5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="rounded-lg bg-green-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800"
            >
              Send Invitation
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default InviteMemberModal

