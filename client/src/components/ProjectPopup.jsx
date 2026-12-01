// client/src/components/ProjectPopup.jsx
// The project overview popup. It opens in the middle of the page with a dark background,
// the same way the Kanban task popups do (a native <dialog> opened with showModal()).
// It only displays what it is given. The page (Projects.jsx) does the fetching.
// It closes with Escape, the Close button, or a click on the dark background.

import { useEffect, useState } from 'react';
import RolePicker from './RolePicker';
import useDialog from '../utils/useKanbanDialog.js'; // the team's hook: opens the dialog, locks the page scroll and gives the focus back
import { roleLabel, rolesFor } from '../utils/projectRoles';
import FavouriteButton from './FavouriteButton';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

// How the small role box looks. The people who run the project are a little stronger, an observer
// has a dashed border (view only), and every other role is quiet, so the names stay the main thing.
function roleBoxStyle(role) {
  if (role === 'owner' || role === 'project manager') return 'border-[var(--border-strong)] text-[var(--text-h)]';
  if (role === 'observer') return 'border-dashed border-[var(--border)] text-[var(--text)]';
  return 'border-[var(--border)] text-[var(--text)]';
}

export default function ProjectPopup({ project, onClose, onInvite, onDelete, onEnter, onFavourite }) {
  const dialogRef = useDialog();
  const [visible, setVisible] = useState(false); // false -> true makes it fade in
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(''); // '' = no role chosen yet, it is required
  const [inviteError, setInviteError] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [sending, setSending] = useState(false); // true while the invite is on its way, so it cannot be sent twice

  // Only people with the invite permission see the invite box (the server checks it again).
  const canInvite = Boolean(project.permissions?.includes('invite_members'));
  const roles = rolesFor(project.currentUserRole);

  // When the popup appears, start the fade-in.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const handleInviteSubmit = async (event) => {
    event.preventDefault();
    setInviteError('');
    setInviteMessage('');
    if (!role) {
      setInviteError('Choose a role for this person.');
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await onInvite(project.id, email, role);
      setInviteMessage(`${email.trim()} invited as ${roleLabel(role)}. They can accept it on their Invitations page.`);
      setEmail('');
      setRole(''); // the next person needs a role chosen too
    } catch (err) {
      setInviteError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`popup-title-${project.id}`}
      // Escape: the browser would only hide the dialog, so we stop that and let the page close it.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dark background lands on the dialog itself (the padding is on the inner div).
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-0 text-left text-sm text-[var(--text-h)] shadow-[var(--shadow)] backdrop:bg-black/50 transition-opacity duration-200 motion-reduce:transition-none ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="p-5 sm:p-6">
        {/* Header: the project name and a Close button */}
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={`popup-title-${project.id}`} className="break-words">
            {project.name}
          </h2>
          <div className="flex shrink-0 items-center gap-2">
            {/* The same star as on the list, with its word, so it is clear what it does */}
            <FavouriteButton favourite={Boolean(project.favourite)} name={project.name} onToggle={onFavourite} showLabel />
            <button
              type="button"
              onClick={() => onClose()}
              className={`min-h-9 rounded-md border border-[var(--border-strong)] px-3 hover:text-[var(--accent)] ${focusRing}`}
            >
              Close
            </button>
          </div>
        </div>

        {/* Top part: members on the left, task numbers on the right */}
        <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
          <ul aria-label="Members" className="m-0 flex list-none flex-col gap-y-2 p-0">
            {project.members.map((member) => (
              <li key={member.email} className="break-words" title={member.email}>
                {member.name}
                {/* The role is a small quiet box, so it is easy to scan down the list */}
                {member.role && (
                  <span className={`ml-2 rounded-sm border px-1.5 py-px align-middle text-[11px] ${roleBoxStyle(member.role)}`}>
                    {roleLabel(member.role)}
                  </span>
                )}
              </li>
            ))}
            {project.invites.map((invite) => {
              const detail = project.inviteDetails?.find((item) => item.email === invite);
              return (
                <li key={invite} className="break-all text-[var(--text)]" title={invite}>
                  {invite} ({detail?.status === 'expired' ? 'invite expired' : 'invited'}{detail ? ` as ${roleLabel(detail.role)}` : ''})
                </li>
              );
            })}
          </ul>

          <dl className="m-0 grid grid-cols-[auto_auto] gap-x-6 gap-y-2">
            <dt>Total Number of Tasks</dt>
            <dd className="m-0 text-right tabular-nums">{project.stats.total}</dd>
            <dt>On Track</dt>
            <dd className="m-0 text-right tabular-nums">{project.stats.onTrack}</dd>
            <dt>Overdue</dt>
            <dd className="m-0 text-right tabular-nums">{project.stats.overdue}</dd>
          </dl>
        </div>

        {/* Bottom part: invite and delete on the left, Enter on the right */}
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div className="flex w-full max-w-xs flex-col items-start gap-2">
            {canInvite &&
              (showInvite ? (
                <form onSubmit={handleInviteSubmit} noValidate className="flex w-full flex-col gap-2">
                  <label htmlFor={`invite-email-${project.id}`}>Invite Someone (email)</label>
                  <input
                    id={`invite-email-${project.id}`}
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={Boolean(inviteError)}
                    aria-describedby={inviteError ? `invite-error-${project.id}` : undefined}
                    autoFocus
                    className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 ${focusRing}`}
                  />
                  <RolePicker id={`invite-role-${project.id}`} value={role} onChange={setRole} roles={roles} />
                  {inviteError && (
                    <p id={`invite-error-${project.id}`} role="alert" className="m-0 text-xs text-[var(--danger)]">
                      {inviteError}
                    </p>
                  )}
                  {inviteMessage && (
                    <p role="status" className="m-0 text-xs text-[var(--success)]">
                      {inviteMessage}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={sending}
                    className={`min-h-9 self-start rounded-md border border-[var(--border-strong)] px-4 hover:text-[var(--accent)] disabled:opacity-60 ${focusRing}`}
                  >
                    {sending ? 'Inviting…' : 'Invite'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowInvite(true)}
                  className={`min-h-9 hover:text-[var(--accent)] ${focusRing}`}
                >
                  Invite Someone
                </button>
              ))}

            <p className="m-0 flex flex-col items-start">
              <button
                type="button"
                disabled={!project.canDelete}
                aria-describedby={`delete-rule-${project.id}`}
                onClick={() => onDelete(project.id)}
                className={`min-h-7 text-[var(--danger)] disabled:opacity-70 ${focusRing}`}
              >
                Delete
              </button>
              <span id={`delete-rule-${project.id}`} className="text-xs leading-snug text-[var(--text)]">
                (all tasks must be finished, or you must be the only member)
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => onEnter(project.id)}
            className={`min-h-11 min-w-32 rounded-md bg-[var(--accent)] px-6 text-[var(--bg)] hover:opacity-90 ${focusRing}`}
          >
            Enter
          </button>
        </div>

        {/* Links to the other pages of this project (built by teammates) */}
        <nav aria-label="Project pages" className="mt-5 flex flex-wrap gap-4 border-t border-[var(--border)] pt-3 text-xs">
          <a href="#kanban" onClick={() => onEnter(project.id, false)} className={`inline-flex min-h-6 items-center ${focusRing}`}>Board</a>
          <a href="#members" onClick={() => onEnter(project.id, false)} className={`inline-flex min-h-6 items-center ${focusRing}`}>Members</a>
          <a href="#prompts" onClick={() => onEnter(project.id, false)} className={`inline-flex min-h-6 items-center ${focusRing}`}>Prompt Library</a>
          <a href="#taskarchive" onClick={() => onEnter(project.id, false)} className={`inline-flex min-h-6 items-center ${focusRing}`}>Archived tasks</a>
          <a href="#tasksitems" onClick={() => onEnter(project.id, false)} className={`inline-flex min-h-6 items-center ${focusRing}`}>Tasks Items</a>
        </nav>
      </div>
    </dialog>
  );
}