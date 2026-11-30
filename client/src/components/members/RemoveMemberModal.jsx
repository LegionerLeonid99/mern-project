// SPRINT 3 - Confirm project member removal.
// Display the selected member's details.
// Prevent accidental removal from the project.
// Check permissions before enabling the removal button.
// Submit the removal through the parent page.
// Prevent repeated requests while saving.

import useDialog from '../../utils/useKanbanDialog.js'

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

function RemoveMemberDialog({
  memberToRemove,
  setMemberToRemove,
  confirmRemoveMember,
  saving,
  canRemoveProjectMember,
}) {
  const dialogRef = useDialog()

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
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby="remove-member-title"
      aria-describedby="remove-member-description"
      onCancel={(event) => {
        event.preventDefault()
        handleClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose()
        }
      }}
      className="kardex-member-modal m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-6 text-left text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50"
    >
      {/* Warning icon */}
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)]">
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
        className="!m-0 !text-xl !font-semibold text-[var(--text-h)]"
      >
        Remove member?
      </h2>

      {/* Explain which member will be removed */}
      <p
        id="remove-member-description"
        className="mt-3 text-sm leading-6 text-[var(--text)]"
      >
        Are you sure you want to remove{' '}
        <strong>{memberToRemove.name}</strong>{' '}
        from this project?
      </p>

      {/* Display the selected member's information */}
      <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
        <p className="text-sm font-semibold text-[var(--text-h)]">
          {memberToRemove.name}
        </p>

        <p className="mt-1 break-all text-xs text-[var(--text)]">
          {memberToRemove.email}
        </p>

        <p className="mt-2 text-xs text-[var(--text)]">
          Current role: {memberToRemove.role}
        </p>
      </div>

      {/* Explain the effect of removing project membership */}
      <p className="mt-4 text-sm text-[var(--danger)]">
        This member will lose access to the project
        through their current membership.
      </p>

      {/* Cancel or confirm the removal */}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          autoFocus
          onClick={handleClose}
          disabled={saving}
          className={`min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
        >
          Cancel
        </button>

        {/* Disable removal without permission or while saving */}
        <button
          type="button"
          onClick={handleRemove}
          disabled={!canRemove}
          className={`min-h-9 rounded-lg bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
        >
          {saving ? 'Removing...' : 'Remove member'}
        </button>
      </div>
    </dialog>
  )
}

function RemoveMemberModal({
  memberToRemove,
  setMemberToRemove,
  confirmRemoveMember,
  saving,
  canRemoveProjectMember,
}) {
  // Do not display the dialog without a selected member.
  if (!memberToRemove) return null

  return (
    <RemoveMemberDialog
      memberToRemove={memberToRemove}
      setMemberToRemove={setMemberToRemove}
      confirmRemoveMember={confirmRemoveMember}
      saving={saving}
      canRemoveProjectMember={canRemoveProjectMember}
    />
  )
}

export default RemoveMemberModal
