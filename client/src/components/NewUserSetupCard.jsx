import { useId, useState } from 'react';
import { api } from '../api/projects';
import { useUserProfile } from '../utils/preferences';
import { recordProjectVisit } from '../utils/recentProjects';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

const STARTER_TEMPLATES = [
  {
    id: 'coursework',
    label: 'Coursework Sprint',
    name: 'Coursework Sprint',
    description: 'Track weekly milestones, tasks, and deliverables with your group.',
  },
  {
    id: 'product',
    label: 'Product Roadmap',
    name: 'Product Roadmap',
    description: 'Organise feature development, bug fixes, and upcoming releases.',
  },
  {
    id: 'kanban',
    label: 'Team Kanban',
    name: 'Team Kanban',
    description: 'Shared workspace board for day-to-day collaboration and handoffs.',
  },
];

/**
 * Reusable onboarding prompt backed by POST /api/projects.
 * Shown to newly registered users (#setup) or workspaces with zero active projects
 * (#home, #projects, #kanban) instead of silently showing hardcoded demo projects.
 */
export default function NewUserSetupCard({
  onCreated,
  onSkip,
  headingLevel = 'h2',
  compact = false,
}) {
  const [profile] = useUserProfile();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [invites, setInvites] = useState([]);
  const [nameError, setNameError] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const headingId = useId();
  const nameId = useId();
  const nameErrorId = useId();
  const descId = useId();
  const inviteId = useId();
  const inviteErrorId = useId();

  const firstName =
    profile?.name && profile.name !== 'Guest'
      ? profile.name.trim().split(/\s+/)[0]
      : '';
  const HeadingTag = headingLevel === 'h1' ? 'h1' : 'h2';

  const applyTemplate = (tpl) => {
    setName(tpl.name);
    setDescription(tpl.description);
    setNameError('');
    setSubmitError('');
  };

  const addInviteEmail = () => {
    const email = inviteInput.trim().toLowerCase();
    if (!email) return true;
    if (!EMAIL_PATTERN.test(email)) {
      setInviteError('Please enter a valid email address.');
      return false;
    }
    if (invites.includes(email)) {
      setInviteError('That email is already on the invite list.');
      return false;
    }
    setInvites([...invites, email]);
    setInviteInput('');
    setInviteError('');
    return true;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      setNameError('Project name must be between 2 and 60 characters.');
      return;
    }

    const typedEmail = inviteInput.trim().toLowerCase();
    if (typedEmail && !EMAIL_PATTERN.test(typedEmail)) {
      setInviteError('Please enter a valid email address.');
      return;
    }
    const allInvites =
      typedEmail && !invites.includes(typedEmail) ? [...invites, typedEmail] : invites;

    setSaving(true);
    try {
      const created = await api('', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmedName,
          description: description.trim(),
          invites: allInvites,
        }),
      });
      recordProjectVisit(created.id, created.name);
      window.dispatchEvent(new Event('projectschange'));
      if (onCreated) {
        onCreated(created);
      } else {
        window.location.assign('#kanban');
      }
    } catch (err) {
      setSubmitError(err.message || 'Could not create your project.');
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className={`rounded-xl border border-[var(--border)] bg-[var(--code-bg)] text-left shadow-[var(--shadow)] ${
        compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            Getting started
          </p>
          <HeadingTag
            id={headingId}
            className="!m-0 !text-xl !font-semibold !tracking-tight text-[var(--text-h)] sm:!text-2xl"
          >
            {firstName ? `Welcome to KARDEX, ${firstName}` : 'Create your first project'}
          </HeadingTag>
          <p className="text-sm text-[var(--text)]">
            Set up your first workspace project in seconds so your Kanban board and tasks are backed by MongoDB.
          </p>
        </div>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className={`min-h-9 shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
          >
            Skip for now
          </button>
        )}
      </div>

      {/* 3-step visual onboarding overview */}
      <ol className="m-0 mt-4 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-3">
        {[
          { step: '1', title: 'Name your project', desc: 'Pick a starter template or type your own.' },
          { step: '2', title: 'Invite teammates', desc: 'Optional — add emails now or later in Members.' },
          { step: '3', title: 'Open your Kanban', desc: 'Start adding cards across To Do to Done.' },
        ].map((item) => (
          <li
            key={item.step}
            className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-xs font-bold text-[var(--accent)]"
            >
              {item.step}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-h)]">{item.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--text)]">{item.desc}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Starter template quick-fill buttons */}
      <div className="mt-5">
        <p className="text-xs font-semibold text-[var(--text-h)]">Quick-start templates</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {STARTER_TEMPLATES.map((tpl) => {
            const active = name.trim() === tpl.name;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                aria-pressed={active}
                className={`min-h-9 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${focusRing} ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--text-h)] hover:bg-[var(--social-bg)]'
                }`}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={nameId} className="mb-1.5 block text-xs font-semibold text-[var(--text-h)]">
              Project name
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
                if (submitError) setSubmitError('');
              }}
              placeholder="e.g. CM6311 Group 10"
              maxLength={60}
              required
              aria-invalid={nameError ? 'true' : undefined}
              aria-describedby={nameError ? nameErrorId : undefined}
              className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] ${focusRing}`}
            />
            {nameError && (
              <p id={nameErrorId} role="alert" className="mt-1 text-xs font-medium text-[#b42318]">
                {nameError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={inviteId} className="mb-1.5 block text-xs font-semibold text-[var(--text-h)]">
              Invite teammates (optional)
            </label>
            <div className="flex gap-2">
              <input
                id={inviteId}
                type="email"
                value={inviteInput}
                onChange={(event) => {
                  setInviteInput(event.target.value);
                  if (inviteError) setInviteError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addInviteEmail();
                  }
                }}
                placeholder="teammate@cardiff.ac.uk"
                aria-invalid={inviteError ? 'true' : undefined}
                aria-describedby={inviteError ? inviteErrorId : undefined}
                className={`min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] ${focusRing}`}
              />
              <button
                type="button"
                onClick={addInviteEmail}
                className={`min-h-9 shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
              >
                Add
              </button>
            </div>
            {inviteError && (
              <p id={inviteErrorId} role="alert" className="mt-1 text-xs font-medium text-[#b42318]">
                {inviteError}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor={descId} className="mb-1.5 block text-xs font-semibold text-[var(--text-h)]">
            Description (optional)
          </label>
          <textarea
            id={descId}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Brief summary of what your team is building…"
            maxLength={280}
            rows={2}
            className={`min-h-9 w-full resize-y rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] ${focusRing}`}
          />
        </div>

        {invites.length > 0 && (
          <ul aria-label="Teammates to invite" className="m-0 flex list-none flex-wrap gap-2 p-0">
            {invites.map((email) => (
              <li
                key={email}
                className="kardex-toast-in inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs text-[var(--text-h)]"
              >
                <span>{email}</span>
                <button
                  type="button"
                  onClick={() => setInvites(invites.filter((item) => item !== email))}
                  aria-label={`Remove ${email}`}
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        {submitError && (
          <p role="alert" className="kardex-toast-in rounded-md border border-[#b42318]/40 bg-[#b42318]/10 px-3 py-2 text-xs font-medium text-[var(--text-h)]">
            {submitError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[var(--text)]">
            You will be added as the project owner automatically.
          </p>
          <button
            type="submit"
            disabled={saving}
            className={`min-h-10 rounded-md bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
          >
            {saving ? 'Creating project…' : 'Create project & open board'}
          </button>
        </div>
      </form>
    </section>
  );
}
