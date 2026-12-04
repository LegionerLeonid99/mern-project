
// SPRINT 3 - Confirm project member removal.
// Display the selected member's details.
// Prevent accidental removal from the project.
// Check permissions before enabling the removal button.
// Submit the removal through the parent page.
// Prevent repeated requests while saving.

function RemoveMemberModal({
  memberToRemove,
  setMemberToRemove,
  confirmRemoveMember,
  saving,
  canRemoveProjectMember,
}) {
  // Do not display the dialog without a selected member.
  if (!memberToRemove) return null

  // Check whether the current user can remove this member.
  const canRemove =
    !saving &&
    canRemoveProjectMember(memberToRemove)

  // Close the dialog without removing the member.
  function handleClose() {
    if (!saving) {
      setMemberToRemove(null)
    }
  }

  // Submit the removal only when permission is granted.
  function handleRemove() {
    if (canRemove) {
      confirmRemoveMember()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-member-title"
        aria-describedby="remove-member-description"
        className="kardex-member-modal max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-900"
      >
        {/* Warning icon */}
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200">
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
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="M5 6l1 14h12l1-14" />
            <path d="M10 10v6" />
            <path d="M14 10v6" />
          </svg>
        </div>

        {/* Removal confirmation heading */}
        <h2
          id="remove-member-title"
          className="!m-0 !text-xl !font-semibold text-gray-900 dark:text-white"
        >
          Remove member?
        </h2>

        {/* Explain which member will be removed */}
        <p
          id="remove-member-description"
          className="mt-3 text-sm leading-6 text-gray-600 dark:text-gray-300"
        >
          Are you sure you want to remove{' '}
          <strong>{memberToRemove.name}</strong>{' '}
          from this project?
        </p>

        {/* Display the selected member's information */}
        <div className="mt-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">
            {memberToRemove.name}
          </p>

          <p className="mt-1 break-all text-xs text-gray-500 dark:text-gray-400">
            {memberToRemove.email}
          </p>

          <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
            Current role: {memberToRemove.role}
          </p>
        </div>

        {/* Explain the effect of removing project membership */}
        <p className="mt-4 text-sm text-red-700 dark:text-red-400">
          This member will lose access to the project
          through their current membership.
        </p>

        {/* Cancel or confirm the removal */}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200"
          >
            Cancel
          </button>

          {/* Disable removal without permission or while saving */}
          <button
            type="button"
            onClick={handleRemove}
            disabled={!canRemove}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Removing...' : 'Remove member'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default RemoveMemberModal
