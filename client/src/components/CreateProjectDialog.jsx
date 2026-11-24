// client/src/components/CreateProjectDialog.jsx
// The dialog for creating a new project: name, description and people to invite.
// It keeps what is typed in the boxes. The page (Projects.jsx) sends it to the server.
// onCreate throws on failure, so the dialog can show the message itself (like the popup's invite form).

import { useState } from 'react';
import useDialog from '../utils/useKanbanDialog.js'; // the team's hook: opens the dialog, locks the page scroll and gives the focus back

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
  const [invites, setInvites] = useState([]); // the emails already added to the list
  const [emailError, setEmailError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Adds the typed email to the list (after a quick check). Returns true if it worked.
  const addEmail = () => {
    const email = emailInput.trim().toLowerCase();
    if (!email) return true; // nothing typed, nothing to add
    if (!EMAIL_PATTERN.test(email)) {
      setEmailError('Please enter a valid email address.');
      return false;
    }
    if (invites.includes(email)) {
      setEmailError('That email is already on the list.');
      return false;
    }
    setInvites([...invites, email]);
    setEmailInput('');
    setEmailError('');
    return true;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    // An email that was typed but not added yet still counts, so it is not lost.
    const typed = emailInput.trim().toLowerCase();
    if (typed && !EMAIL_PATTERN.test(typed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    const allInvites = typed && !invites.includes(typed) ? [...invites, typed] : invites;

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

        {/* Invite people: type an email, press Enter or Add, and it joins the list below */}
        <div className="flex flex-col gap-1">
          <label htmlFor="new-invite">Invite team members (optional)</label>
          <div className="flex gap-2">
            <input
              id="new-invite"
              type="email"
              value={emailInput}
              onChange={(event) => setEmailInput(event.target.value)}
              onKeyDown={(event) => {
                // Enter adds the email. Without this it would create the project.
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addEmail();
                }
              }}
              placeholder="name@example.com"
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'invite-email-error' : undefined}
              className={field}
            />
            <button type="button" onClick={addEmail} className={button}>
              Add
            </button>
          </div>
          {emailError && (
            <p id="invite-email-error" role="alert" className="m-0 text-xs text-[var(--danger)]">
              {emailError}
            </p>
          )}
          <p className="m-0 text-xs text-[var(--text)]">No email is sent yet. The invite is saved on the project.</p>
        </div>

        {invites.length > 0 && (
          <ul aria-label="People to invite" className="m-0 flex list-none flex-col gap-1 p-0">
            {invites.map((email) => (
              <li key={email} className="flex items-center justify-between gap-3">
                <span className="break-all">{email}</span>
                <button
                  type="button"
                  onClick={() => setInvites(invites.filter((item) => item !== email))}
                  aria-label={`Remove ${email}`}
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