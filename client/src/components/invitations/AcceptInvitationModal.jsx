
// SPRINT 3 - Accept a secure project invitation.
//
// This component:
// - Displays the invitation acceptance dialog.
// - Allows users to enter or paste an invitation link.
// - Displays validation errors returned by Members.jsx.
// - Prevents duplicate submissions while accepting.
// - Clears invitation information when the dialog closes.
// - Supports keyboard navigation and dark mode.
//
// Invitation validation and backend requests are handled
// by the parent Members.jsx page.

import { useEffect, useRef } from 'react'

function AcceptInvitationModal({
  handleAcceptInvitation,
  acceptLink,
  setAcceptLink,
  setAcceptError,
  acceptError,
  accepting,
  setIsAcceptOpen,
  clearInvitationUrl,
}) {
  // References used to manage keyboard focus.
  const dialogRef = useRef(null)
  const inputRef = useRef(null)

  // Focus the invitation input when the dialog opens.
  useEffect(() => {
    const previousFocus = document.activeElement

    inputRef.current?.focus()

    // Restore focus when the dialog closes.
    return () => {
      previousFocus?.focus?.()
    }
  }, [])

  // Close the dialog and clear private invitation information.
  function handleClose() {
    // Prevent closing while the backend request is running.
    if (accepting) return

    setIsAcceptOpen(false)
    setAcceptLink('')
    setAcceptError('')

    // Remove invitation credentials from the browser URL.
    clearInvitationUrl()
  }

  // Update the invitation link entered by the user.
  function handleLinkChange(event) {
    setAcceptLink(event.target.value)

    // Clear previous errors when the user edits the link.
    setAcceptError('')
  }

  // Manage keyboard navigation inside the dialog.
  function handleKeyDown(event) {
    // Allow the user to close the dialog using Escape.
    if (event.key === 'Escape') {
      event.stopPropagation()
      handleClose()
      return
    }

    if (event.key !== 'Tab') return

    // Find the available keyboard controls.
    const elements = dialogRef.current?.querySelectorAll(
      'button:not(:disabled), input:not(:disabled)'
    )

    // Keep focus inside the dialog while accepting.
    if (!elements?.length) {
      event.preventDefault()
      return
    }

    const first = elements[0]
    const last = elements[elements.length - 1]

    // Prevent keyboard focus from leaving the dialog.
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="accept-invitation-title"
        aria-describedby="accept-invitation-description"
        onKeyDown={handleKeyDown}
        className="kardex-accept-invitation max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-900"
      >
        {/* Invitation icon */}
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect
              x="3"
              y="5"
              width="18"
              height="14"
              rx="2"
            />

            <path d="m3 7 9 6 9-6" />
          </svg>
        </div>

        {/* Dialog heading */}
        <h2
          id="accept-invitation-title"
          className="!m-0 !text-xl !font-semibold text-gray-900 dark:text-white"
        >
          Accept project invitation
        </h2>

        {/* Explain how the invitation works */}
        <p
          id="accept-invitation-description"
          className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300"
        >
          Enter the invitation link shared with you by a
          project Owner or Project Manager.
        </p>

        {/* Submit the invitation through Members.jsx */}
        <form
          onSubmit={handleAcceptInvitation}
          className="mt-5"
        >
          {/* Invitation link field */}
          <label
            htmlFor="accept-invitation-link"
            className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-200"
          >
            Invitation link
          </label>

          <input
            ref={inputRef}
            id="accept-invitation-link"
            type="url"
            value={acceptLink}
            onChange={handleLinkChange}
            placeholder="Paste your invitation link"
            autoComplete="off"
            spellCheck={false}
            required
            disabled={accepting}
            aria-invalid={Boolean(acceptError)}
            aria-describedby={
              acceptError
                ? 'accept-invitation-error'
                : undefined
            }
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />

          {/* Explain the email verification requirement */}
          <div className="mt-4 rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
            <p className="text-xs leading-5 text-gray-600 dark:text-gray-300">
              You must be signed in using the email address
              that received the invitation.
            </p>
          </div>

          {/* Display validation or backend errors */}
          {acceptError && (
            <p
              id="accept-invitation-error"
              role="alert"
              className="mt-3 text-sm text-red-700 dark:text-red-400"
            >
              {acceptError}
            </p>
          )}

          {/* Dialog actions */}
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={handleClose}
              disabled={accepting}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200"
            >
              Cancel
            </button>

            {/* Prevent empty or repeated submissions */}
            <button
              type="submit"
              disabled={
                accepting ||
                !acceptLink.trim()
              }
              className="rounded-lg bg-green-800 px-4 py-2 text-sm font-medium text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {accepting
                ? 'Accepting...'
                : 'Accept invitation'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default AcceptInvitationModal
