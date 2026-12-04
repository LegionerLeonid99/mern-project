// client/src/components/members/InviteMemberModal.jsx
// SPRINT 3 - Invite a new member to the selected project.
// Display permitted roles, validate invitations and handle errors.
//
// SPRINT 6 - Reuse the shared role picker and native dialog hook
// to reduce duplication and improve consistency across the application.

import { useState } from 'react';
import RolePicker from '../RolePicker';
import { INVITE_ROLES } from '../../utils/projectRoles';
import useDialog from '../../utils/useKanbanDialog.js';

function InviteMemberModal({
  onClose,
  onInvite,
  error,
  allowedRoles = [],
  saving = false,
}) {
  const dialogRef = useDialog();
  const [email, setEmail] = useState('');

  // Convert permitted role labels into the shared role picker format.
  const permittedRoles = INVITE_ROLES.filter((role) =>
    allowedRoles.some(
      (allowedRole) =>
        allowedRole.trim().toLowerCase() === role.value
    )
  );

  // Default to the first permitted role.
  const [role, setRole] = useState(
    permittedRoles[0]?.value || ''
  );

  // Ensure the selected role remains permitted.
  const selectedRole = permittedRoles.some(
    (availableRole) => availableRole.value === role
  )
    ? role
    : permittedRoles[0]?.value || '';

  // Prevent the dialog from closing during an invitation request.
  function handleClose() {
    if (!saving) onClose();
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (saving || !email.trim() || !selectedRole) return;

    // Preserve the role format expected by Members.jsx.
    const permittedRole = allowedRoles.find(
      (allowedRole) =>
        allowedRole.trim().toLowerCase() === selectedRole
    );

    if (!permittedRole) return;

    onInvite({
      email: email.trim().toLowerCase(),
      role: permittedRole,
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="invite-member-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
      className="kardex-invite-modal m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-6 text-left text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50"
    >
      <h2
        id="invite-member-title"
        className="!m-0 !text-xl !font-semibold text-[var(--text-h)]"
      >
        Invite member
      </h2>

      <p className="mt-2 text-sm text-[var(--text)]">
        Invite someone to collaborate on this project.
      </p>

      <form onSubmit={handleSubmit} className="mt-5">
        <label
          htmlFor="invite-email"
          className="mb-2 block text-sm font-medium text-[var(--text-h)]"
        >
          Email address
        </label>

        <input
          id="invite-email"
          name="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Enter email address"
          autoComplete="email"
          autoFocus
          required
          disabled={saving}
          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)]"
        />

        {/* SPRINT 6 - Share role selection and descriptions
            with the project creation dialog. */}
        <div className="mt-5">
          <RolePicker
            id="invite-role"
            value={selectedRole}
            onChange={setRole}
            roles={permittedRoles}
            disabled={saving || !permittedRoles.length}
          />
        </div>

        {/* SPRINT 3 - Explain how recipients accept invitations. */}
        <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
          <p className="text-xs text-[var(--text)]">
            The recipient can accept the invitation from their
            Invitations page or use a private invitation link.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 text-sm text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {!permittedRoles.length && (
          <p
            role="alert"
            className="mt-3 text-sm text-[var(--danger)]"
          >
            You do not have permission to assign a role.
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              saving ||
              !email.trim() ||
              !selectedRole
            }
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Creating invitation...' : 'Invite member'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default InviteMemberModal;