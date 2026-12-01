// client/src/components/CreateProjectDialog.jsx
// The dialog for creating a new project: name, description and people to invite (each with a role).
// It keeps what is typed in the boxes. The page (Projects.jsx) sends it to the server.
// onCreate throws on failure, so the dialog can show the message itself (like the popup's invite form).

import { useState } from 'react';
import RolePicker from './RolePicker';
import useDialog from '../utils/useKanbanDialog.js'; // the team's hook: opens the dialog, locks the page scroll and gives the focus back
import { roleLabel } from '../utils/projectRoles';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const field = `min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`;
const button = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 hover:text-[var(--accent)] ${focusRing}`;

// Same simple email check as the server (something@something.something, no spaces).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CreateProjectDialog({ onCreate, onClose, initialName = '', initialDescription = '' }) {
  const dialogRef = useDialog();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [emailInput, setEmailInput] = useState(''); // the email being typed
  const [roleInput, setRoleInput] = useState(''); // the role chosen for that email ('' = not chosen yet)
  const [invites, setInvites] = useState([]); // the people already added: { email, role }
  const [addError, setAddError] = useState(''); // problem with the person being added (email or role)
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Checks the person being added. Returns an error message, or '' if the email and the role are fine.
  const checkPerson = (email) => {
    if (!EMAIL_PATTERN.test(email)) return 'Please enter a valid email address.';
    if (invites.some((invite) => invite.email === email)) return 'That email is already on the list.';
    if (!roleInput) return 'Choose a role for this person.';
    return '';
  };

  // Adds the typed email with the chosen role to the list. The role is required.
  const addPerson = () => {
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      setAddError('Type an email address first.');
      return;
    }
    const problem = checkPerson(email);
    if (problem) {
      setAddError(problem);
      return;
    }
    setInvites([...invites, { email, role: roleInput }]);
    setEmailInput('');
    setRoleInput(''); // the next person needs a role chosen too
    setAddError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    // An email that was typed but not added yet still counts, so it is not lost.
    const typed = emailInput.trim().toLowerCase();
    if (typed) {
      const problem = checkPerson(typed);
      if (problem) {
        setAddError(problem);
        return;
      }
    }
    const allInvites = typed ? [...invites, { email: typed, role: roleInput }] : invites;

    setSaving(true);
    try {
      await onCreate({ name, description, invites: allInvites });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="create-title"
      // Escape: the browser would only hide the dialog, so we stop that and let the page close it.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50 sm:p-6"
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <h2 id="create-title">Create a new project</h2>

        <div className="flex flex-col gap-1">
          <label htmlFor="new-name">Project name</label>
          <input
            id="new-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(''); // the old message is about the old text
            }}
            maxLength={60}
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'create-error' : undefined}
            className={field}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="new-description">Description (optional)</label>
          <textarea
            id="new-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={280}
            rows={3}
            className={`${field} resize-y py-1`}
          />
        </div>

        {/* Invite people: type an email, choose a role (required), press Invite and the person joins the list below */}
        <fieldset className="m-0 flex flex-col gap-2 rounded-md border border-[var(--border)] p-3">
          <legend className="px-1">Invite team members (optional)</legend>
          <label htmlFor="new-invite">Invite Someone (email)</label>
          <input
            id="new-invite"
            type="email"
            value={emailInput}
            onChange={(event) => setEmailInput(event.target.value)}
            onKeyDown={(event) => {
              // Enter adds the person. Without this it would create the project.
              if (event.key === 'Enter') {
                event.preventDefault();
                addPerson();
              }
            }}
            placeholder="name@example.com"
            aria-invalid={Boolean(addError)}
            aria-describedby={addError ? 'invite-add-error' : undefined}
            className={field}
          />
          <RolePicker id="new-invite-role" value={roleInput} onChange={setRoleInput} />
          {addError && (
            <p id="invite-add-error" role="alert" className="m-0 text-xs text-[var(--danger)]">
              {addError}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-xs text-[var(--text)]">They get the invitation when the project is created, and see it on their Invitations page.</p>
            <button type="button" onClick={addPerson} className={`${button} shrink-0`}>
              Invite
            </button>
          </div>
        </fieldset>

        {invites.length > 0 && (
          <ul aria-label="People to invite" className="m-0 flex list-none flex-col gap-1 p-0">
            {invites.map((invite) => (
              <li key={invite.email} className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-all">
                  {invite.email} <span className="text-xs text-[var(--text)]">as {roleLabel(invite.role)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setInvites(invites.filter((item) => item.email !== invite.email))}
                  aria-label={`Remove ${invite.email}`}
                  className={`min-h-9 shrink-0 text-[var(--danger)] ${focusRing}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p id="create-error" role="alert" className="m-0 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className={button}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`min-h-9 rounded-md bg-[var(--accent)] px-4 text-[var(--bg)] hover:opacity-90 disabled:opacity-60 ${focusRing}`}
          >
            {saving ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </form>
    </dialog>
  );
}