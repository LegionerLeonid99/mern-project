
// SPRINT 3 - Change project member roles.
// Display the selected member's current role.
// List the roles the signed-in user is allowed to assign.
// Submit role changes through the Members page.
// Prevent duplicate submissions while saving.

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-role-title"
        className="kardex-member-modal max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-900"
      >
        {/* Dialog heading */}
        <h2
          id="change-role-title"
          className="!m-0 !text-xl !font-semibold text-gray-900 dark:text-white"
        >
          Change member role
        </h2>

        {/* Display the selected member */}
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          Choose a new project role for{' '}
          <strong>{memberToEdit.name}</strong>.
        </p>

        {/* Current project role */}
        <div className="mt-4 rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Current role
          </p>

          <p className="mt-1 text-sm font-medium text-gray-900 dark:text-white">
            {memberToEdit.role}
          </p>
        </div>

        {/* Role selection form */}
        <form onSubmit={handleSubmit}>
          <label
            htmlFor="new-member-role"
            className="mb-2 mt-4 block text-sm font-medium text-gray-700 dark:text-gray-200"
          >
            New role
          </label>

          {/* Only display permitted roles */}
          <select
            id="new-member-role"
            value={newRole}
            onChange={(event) =>
              setNewRole(event.target.value)
            }
            disabled={saving}
            required
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          >
            {assignableRoles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          {/* Explain the effect of changing a role */}
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Changing this role may affect the member's
            permissions within the project.
          </p>

          {/* Dialog actions */}
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200"
            >
              Cancel
            </button>

            {/* Disable saving when the role has not changed */}
            <button
              type="submit"
              disabled={!canSave}
              className="rounded-lg bg-green-800 px-4 py-2 text-sm font-medium text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default ChangeRoleModal
