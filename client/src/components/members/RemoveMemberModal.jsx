// client/src/components/members/RemoveMemberModal.jsx
// SPRINT 3 - Confirm project member removal.
// Display the selected member's details.
// Prevent accidental removal from the project.
// Check permissions before enabling the removal button.
// Submit the removal through the parent page.
// Prevent repeated requests while saving.

// SPRINT 6 - Keep the removal dialog consistent with the
// other member dialogs and improve disabled button feedback.

import useDialog from '../../utils/useKanbanDialog.js';

// Keep keyboard focus visible on the dialog buttons.
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

function RemoveMemberDialog({
  memberToRemove,
  setMemberToRemove,
  confirmRemoveMember,
  saving,
  canRemoveProjectMember,
}) {
  // Use the shared dialog hook to manage focus and scrolling.
  const dialogRef = useDialog();

  // Check whether the current user can remove this member.
  const canRemove =
    !saving && canRemoveProjectMember(memberToRemove);

  // Do not close the dialog while the removal is in progress.
  function handleClose() {
    if (!saving) {
      setMemberToRemove(null);
    }
  }

  // Check permission again before submitting the removal.
  function handleRemove() {
    if (canRemove) {
      confirmRemoveMember();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby="remove-member-title"
      aria-describedby="remove-member-description"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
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

      <p
        id="remove-member-description"
        className="mt-3 text-sm leading-6 text-[var(--text)]"
      >
        Are you sure you want to remove{' '}
        <strong>{memberToRemove.name}</strong>{' '}
        from this project?
      </p>

      {/* Show the member's details so the user can check
          they are removing the correct person. */}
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

      {/* Explain what happens when the member is removed. */}
      <p className="mt-4 text-sm text-[var(--danger)]">
        This member will lose access to the project
        through their current membership.
      </p>

      {/* Cancel or confirm the removal */}
      <div className="mt-6 flex justify-end gap-3">
        {/* Focus Cancel first to help prevent accidental removal. */}
        <button
          type="button"
          autoFocus
          onClick={handleClose}
          disabled={saving}
          className={`min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
        >
          Cancel
        </button>

        {/* Disable removal if permission is missing
            or a request is already running. */}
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
  );
}

function RemoveMemberModal({
  memberToRemove,
  setMemberToRemove,
  confirmRemoveMember,
  saving,
  canRemoveProjectMember,
}) {
  // Only open the dialog when a member has been selected.
  if (!memberToRemove) return null;

  return (
    <RemoveMemberDialog
      memberToRemove={memberToRemove}
      setMemberToRemove={setMemberToRemove}
      confirmRemoveMember={confirmRemoveMember}
      saving={saving}
      canRemoveProjectMember={canRemoveProjectMember}
    />
  );
}

export default RemoveMemberModal;