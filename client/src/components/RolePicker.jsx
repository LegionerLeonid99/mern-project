// client/src/components/RolePicker.jsx
// A required scrollable role list with a preview underneath: the name of the chosen role and what it can do.
// Nothing is chosen at first, so the person has to pick a role on purpose.
// Used when inviting someone (the create dialog and the project popup). It keeps no state:
// the page that uses it holds the chosen role ('' means none yet) and gets it back through onChange.

import { INVITE_ROLES } from '../utils/projectRoles';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

export default function RolePicker({ id, value, onChange, roles = INVITE_ROLES, disabled = false }) {
  const selected = roles.find((role) => role.value === value);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>Role (required)</label>

      <select
        id={id}
        size={4}
        value={selected ? selected.value : ''}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required
        aria-describedby={`${id}-description`}
        className={`w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] p-2 text-[var(--text-h)] ${focusRing}`}
      >
        <option value="" disabled>Choose a role…</option>

        {roles.map((role) => (
          <option key={role.value} value={role.value}>
            {role.label}
          </option>
        ))}
      </select>

      <p
        id={`${id}-description`}
        className="m-0 rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 text-xs"
      >
        {selected ? (
          <>
            <strong className="text-[var(--text-h)]">
              {selected.label}:
            </strong> {selected.description}
          </>
        ) : (
          'Choose a role to see what it can do.'
        )}
      </p>
    </div>
  );
}