import { useId, useState } from 'react';
import { api } from '../api/projects';
import { recordProjectVisit } from '../utils/recentProjects';
import CreateProjectDialog from './CreateProjectDialog';
import ImportGithubModal from './ImportGithubModal';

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
 * Shown to newly registered users (#setup) or workspaces with zero active
 * projects (#home dashboard's empty state) instead of silently showing
 * hardcoded demo projects.
 *
 * Simplified to match the agreed wireframe: no inline project-name/invite
 * form on this screen — pick one of the three starter templates, see a
 * one-line confirmation, and create. Inviting teammates and renaming the
 * project both move to the Members page afterward (step 2's own copy
 * says so: "Add collaborators now or later in Members").
 */
export default function NewUserSetupCard({
  onCreated,
  headingLevel = 'h2',
  compact = false,
}) {
  const [selectedId, setSelectedId] = useState(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showGithubImport, setShowGithubImport] = useState(false);

  const headingId = useId();
  const HeadingTag = headingLevel === 'h1' ? 'h1' : 'h2';

  const selected = STARTER_TEMPLATES.find((tpl) => tpl.id === selectedId) || null;

  // Same "create project" modal used everywhere else in the app
  // (Projects.jsx, Archived.jsx, ProjectBoard.jsx) instead of a bespoke
  // inline create flow here. It must throw on failure so the dialog
  // shows its own inline error.
  const handleDialogCreate = async ({ name, description, invites }) => {
    const created = await api('', {
      method: 'POST',
      body: JSON.stringify({ name, description, invites }),
    });
    recordProjectVisit(created.id, created.name);
    window.dispatchEvent(new Event('projectschange'));
    setShowCreateDialog(false);
    if (onCreated) {
      onCreated(created);
    } else {
      window.location.assign('#kanban');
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
            Your workspace
          </p>
          <HeadingTag
            id={headingId}
            className="!m-0 !text-xl !font-semibold !tracking-tight text-[var(--text-h)] sm:!text-2xl"
          >
            Set up your project in three steps
          </HeadingTag>
          <p className="text-sm text-[var(--text)]">
            Choose a starting point, invite your team, then open your board.
          </p>
        </div>
      </div>

      {/* 3-step visual onboarding overview */}
      <ol className="m-0 mt-4 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-3">
        {[
          { step: '1', title: 'Name your project', desc: 'Pick a starter template or type your own.' },
          { step: '2', title: 'Invite teammates', desc: 'Add collaborators now or later in Members.' },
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

      {/* Quick-start templates */}
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4 border-t border-[var(--border)] pt-5">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text-h)]">Quick-start templates</p>
          <p className="max-w-xs text-[11px] leading-snug text-[var(--text)]">
            Start with a board structure that already fits your work.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {STARTER_TEMPLATES.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                aria-pressed={active}
                className={`min-h-9 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${focusRing} ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)] font-semibold'
                    : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--text-h)] hover:bg-[var(--social-bg)]'
                }`}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selection summary + create */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-5">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-[var(--text-h)]">Let's get your first project started</p>
          <p className={`text-xs ${selected ? 'text-[var(--accent)]' : 'text-[var(--text)]'}`}>
            {selected
              ? `${selected.label} is ready to set up.`
              : 'Pick a template above, or create a blank project and set it up yourself.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowGithubImport(true)}
            aria-haspopup="dialog"
            className={`min-h-10 shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--text-h)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] ${focusRing}`}
          >
            Import from GitHub
          </button>
          <button
            type="button"
            onClick={() => setShowCreateDialog(true)}
            className={`min-h-10 shrink-0 rounded-md bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 ${focusRing}`}
          >
            + Create a project
          </button>
        </div>
      </div>

      {showCreateDialog && (
        <CreateProjectDialog
          initialName={selected ? selected.name : ''}
          initialDescription={selected ? selected.description : ''}
          onCreate={handleDialogCreate}
          onClose={() => setShowCreateDialog(false)}
        />
      )}
      {showGithubImport && (
        <ImportGithubModal
          onImported={({ project }) => {
            setShowGithubImport(false);
            if (onCreated) {
              onCreated(project);
            } else {
              window.location.assign('#kanban');
            }
          }}
          onClose={() => setShowGithubImport(false)}
        />
      )}
    </section>
  );
}