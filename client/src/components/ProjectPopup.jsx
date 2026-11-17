// client/src/components/ProjectPopup.jsx
// The small popup that fades in right under a project's "+" button.
// It only displays what it is given. The page (Projects.jsx) does the fetching.
// It closes with Escape or by clicking anywhere outside of it.

import { useEffect, useRef, useState } from 'react';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

export default function ProjectPopup({ project, onClose, onInvite, onDelete, onEnter }) {
  const popupRef = useRef(null);
  const [visible, setVisible] = useState(false); // false -> true makes it fade in
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');

  // When the popup appears: start the fade-in and move the keyboard focus into it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    popupRef.current.focus();
    return () => cancelAnimationFrame(frame);
  }, []);

  // Close when the user clicks outside. The "+" button and the popup share the same
  // parent, so a click on the "+" counts as inside (the "+" handles its own toggle).
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!popupRef.current.parentElement.contains(event.target)) onClose(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  // Escape closes the popup and puts the focus back on the "+" button.
  const handleKeyDown = (event) => {
    if (event.key === 'Escape') onClose(true);
  };

  const handleInviteSubmit = async (event) => {
    event.preventDefault();
    setInviteError('');
    setInviteMessage('');
    try {
      await onInvite(project.id, email);
      setInviteMessage(`Invite saved for ${email.trim()}.`);
      setEmail('');
    } catch (err) {
      setInviteError(err.message);
    }
  };

  return (
    <div
      ref={popupRef}
      role="dialog"
      aria-label={`Overview of ${project.name}`}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className={`absolute right-0 top-full z-10 mt-2 w-[min(30rem,calc(100vw-3rem))] rounded-xl border border-[var(--popup-border)] bg-[var(--popup-bg)] p-5 text-left text-sm text-[var(--popup-text)] [text-shadow:var(--popup-text-shadow)] [box-shadow:var(--popup-shadow)] backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Top part: members on the left, task numbers on the right */}
      <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
        <ul aria-label="Members" className="m-0 grid list-none grid-cols-2 content-start gap-x-6 gap-y-2 p-0">
          {project.members.map((member) => (
            <li key={member.email} className="break-words" title={member.email}>
              {member.name}
            </li>
          ))}
          {project.invites.map((invite) => (
            <li key={invite} className="col-span-2 break-all text-[var(--text)]" title={invite}>
              {invite} (invited)
            </li>
          ))}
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
        <div className="flex max-w-[16rem] flex-col items-start gap-2">
          {showInvite ? (
            <form onSubmit={handleInviteSubmit} noValidate className="flex flex-col gap-2">
              <label htmlFor={`invite-email-${project.id}`}>Invite Someone (email)</label>
              <div className="flex gap-2">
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
                <button
                  type="submit"
                  className={`min-h-9 rounded-md border border-[var(--border-strong)] px-3 ${focusRing}`}
                >
                  Send
                </button>
              </div>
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
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowInvite(true)}
              className={`min-h-9 hover:text-[var(--text)] ${focusRing}`}
            >
              Invite Someone
            </button>
          )}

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
              (all tasks must be finished or no team members present)
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onEnter(project.id)}
          className={`min-h-11 min-w-32 rounded-md bg-[var(--primary-bg)] px-6 text-white hover:bg-[var(--primary-hover)] ${focusRing}`}
        >
          Enter
        </button>
      </div>

      {/* Links to the other pages of this project (built by teammates) */}
      <nav aria-label="Project pages" className="mt-5 flex flex-wrap gap-4 border-t border-[var(--popup-border)] pt-3 text-xs">
        <a href="#kanban" onClick={() => onEnter(project.id, false)} className={focusRing}>Board</a>
        <a href="#members" onClick={() => onEnter(project.id, false)} className={focusRing}>Members</a>
        <a href="#tasksitems" onClick={() => onEnter(project.id, false)} className={focusRing}>Tasks Items</a>
        <a href="#tasksdone" onClick={() => onEnter(project.id, false)} className={focusRing}>Tasks Done</a>
      </nav>
    </div>
  );
}