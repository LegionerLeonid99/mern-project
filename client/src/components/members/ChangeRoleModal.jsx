// client/src/components/members/ChangeRoleModal.jsx
// SPRINT 3 - Change project member roles.
// Display the selected member's current role.
// List the roles the signed-in user is allowed to assign.
// Submit role changes through the Members page.
// Prevent duplicate submissions while saving.

// SPRINT 6 - Use the shared role picker instead of
// creating a separate dropdown for changing roles.
// SPRINT 6 - Display role change errors returned by the server.

import RolePicker from '../RolePicker';
import { INVITE_ROLES } from '../../utils/projectRoles';
import useDialog from '../../utils/useKanbanDialog.js';

// Keep keyboard focus visible on the dialog buttons.
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

function ChangeRoleDialog({
  memberToEdit,
  newRole,
  setNewRole,
  setMemberToEdit,
  saveRoleChange,
  saving,
  canChangeMemberRole,
  assignableRoles,
  error,
}) {
  // Open the dialog using the shared dialog hook.
  const dialogRef = useDialog();

  // SPRINT 6 - Only show roles the current user can assign.
  const permittedRoles = INVITE_ROLES.filter((role) =>
    assignableRoles.some(
      (allowedRole) =>
        allowedRole.trim().toLowerCase() === role.value
    )
  );

  // The shared role picker uses lowercase role values.
  const selectedRole = permittedRoles.find(
    (role) => role.value === newRole.trim().toLowerCase()
  )?.value || '';

  // Only allow saving if the user has permission
  // and the selected role is different from the current role.
  const canSave =
    !saving &&
    canChangeMemberRole(memberToEdit) &&
    Boolean(selectedRole) &&
    assignableRoles.includes(newRole) &&
    newRole.trim().toLowerCase() !==
      memberToEdit.role.trim().toLowerCase();

  // Pass the original role name back to the Members page.
  function handleRoleChange(value) {
    const permittedRole = assignableRoles.find(
      (role) => role.trim().toLowerCase() === value
    );

    if (permittedRole) {
      setNewRole(permittedRole);
    }
  }

  // Do not close the dialog while changes are being saved.
  function handleClose() {
    if (!saving) {
      setMemberToEdit(null);
    }
  }

  // Submit the role change through the parent component.
  function handleSubmit(event) {
    event.preventDefault();

    if (canSave) {
      saveRoleChange();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="change-role-title"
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
      {/* Dialog heading */}
      <h2
        id="change-role-title"
        className="!m-0 !text-xl !font-semibold text-[var(--text-h)]"
      >
        Change member role
      </h2>

      {/* Show which member is being edited */}
      <p className="mt-2 text-sm text-[var(--text)]">
        Choose a new project role for{' '}
        <strong>{memberToEdit.name}</strong>.
      </p>

      {/* Display the member's current role */}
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

        {/* SPRINT 6 - Use the same role picker as the
            invite member and create project dialogs. */}
        <div className="mt-4">
          <RolePicker
            id="new-member-role"
            value={selectedRole}
            onChange={handleRoleChange}
            roles={permittedRoles}
            disabled={saving || !permittedRoles.length}
          />
        </div>

        {/* Explain how changing a role affects the member */}
        <p className="mt-3 text-xs text-[var(--text)]">
          Changing this role may affect the member's
          permissions within the project.
        </p>

        {/* Show a warning if no roles can be assigned */}
        {!permittedRoles.length && (
          <p
            role="alert"
            className="mt-3 text-sm text-[var(--danger)]"
          >
            You do not have permission to assign a role.
          </p>
        )}

        {/* SPRINT 6 - Show an error if the server rejects the change */}
        {error && (
          <p
            role="alert"
            className="mt-3 text-sm text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {/* Cancel or save the role change */}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className={`min-h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
          >
            Cancel
          </button>

          {/* Disable saving until a different role is selected */}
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
  );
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
  error = '',
}) {
  // Do not open the dialog until a member has been selected.
  if (!memberToEdit) return null;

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
      error={error}
    />
  );
}

export default ChangeRoleModal;