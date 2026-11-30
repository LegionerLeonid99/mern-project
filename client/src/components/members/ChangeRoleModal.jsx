// SPRINT 3 - Change project member roles.
// Display the selected member's current role.
// List the roles the signed-in user is allowed to assign.
// Submit role changes through the Members page.
// Prevent duplicate submissions while saving.

import useDialog from '../../utils/useKanbanDialog.js'

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

function ChangeRoleDialog({
  memberToEdit,
  newRole,
  setNewRole,
  setMemberToEdit,
  saveRoleChange,
  saving,
  canChangeMemberRole,
  assignableRoles,
}) {
  const dialogRef = useDialog()

  // Check whether the selected role can be saved.
  const canSave =
    !saving &&
    canChangeMemberRole(memberToEdit) &&
    assignableRoles.includes(newRole) &&
    newRole !== memberToEdit.role

  // Close the dialog without changing the member's role.
  function handleClose() {
    if (!saving) {
      setMemberToEdit(null)
    }
  }

  // Submit the selected role to the parent component.
  function handleSubmit(event) {
    event.preventDefault()

    if (canSave) {
      saveRoleChange()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="change-role-title"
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
      {/* Dialog heading */}
      <h2
        id="change-role-title"
        className="!m-0 !text-xl !font-semibold text-[var(--text-h)]"
      >
        Change member role
      </h2>

      {/* Display the selected member */}
      <p className="mt-2 text-sm text-[var(--text)]">
        Choose a new project role for{' '}
        <strong>{memberToEdit.name}</strong>.
      </p>

      {/* Current project role */}
      <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
        <p className="text-xs text-[var(--text)]">
          Current role
        </p>

        <p className="mt-1 text-sm font-medium text-[var(--text-h)]">
          {memberToEdit.role}
        </p>
      </div>

      {/* Role selection form */}
      <form onSubmit={handleSubmit}>
        <label
          htmlFor="new-member-role"
          className="mb-2 mt-4 block text-sm font-medium text-[var(--text-h)]"
        >
          New role
        </label>

        {/* Only display permitted roles */}
        <select
          id="new-member-role"
          autoFocus
          value={newRole}
          onChange={(event) =>
            setNewRole(event.target.value)
          }
          disabled={saving}
          required
          className={`w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-3 text-sm text-[var(--text-h)] ${focusRing}`}
        >
          {assignableRoles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>

        {/* Explain the effect of changing a role */}
        <p className="mt-3 text-xs text-[var(--text)]">
          Changing this role may affect the member's
          permissions within the project.
        </p>

        {/* Dialog actions */}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className={`min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
          >
            Cancel
          </button>

          {/* Disable saving when the role has not changed */}
          <button
            type="submit"
            disabled={!canSave}
            className={`min-h-9 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function ChangeRoleModal({
  memberToEdit,
  newRole,
  setNewRole,
  setMemberToEdit,
  saveRoleChange,
  saving,
  canChangeMemberRole,
  assignableRoles = [],
}) {
  // Do not display the dialog without a selected member.
  if (!memberToEdit) return null

  return (
    <ChangeRoleDialog
      memberToEdit={memberToEdit}
      newRole={newRole}
      setNewRole={setNewRole}
      setMemberToEdit={setMemberToEdit}
      saveRoleChange={saveRoleChange}
      saving={saving}
      canChangeMemberRole={canChangeMemberRole}
      assignableRoles={assignableRoles}
    />
  )
}

export default ChangeRoleModal
