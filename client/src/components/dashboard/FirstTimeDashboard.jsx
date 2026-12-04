import { useState } from 'react';
import CreateProjectDialog from '../CreateProjectDialog';
import { api } from '../../api/projects';
import { CheckListIcon, ClockIcon, FolderIcon, PlusIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * What a signed-in user with no projects sees instead of the dashboard: one call to
 * action to create a first project. MainContent decides when to render it (the
 * hasProjects check); the WelcomeStrip above is not part of it.
 */
const HIGHLIGHTS = [
  { icon: CheckListIcon, title: 'Track tasks on a Kanban board', text: 'Move work through stages, assign it, and set deadlines.' },
  { icon: ClockIcon, title: 'See AI context logged on tasks', text: "Keep a record of the prompts and context behind a task's work." },
  { icon: FolderIcon, title: 'Keep deadlines and activity in one place', text: 'Everything that happens across your projects, in one feed.' },
];

export default function FirstTimeDashboard({ onProjectCreated }) {
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');

  // Mirrors Projects.jsx handleCreate: throw on failure so the dialog shows the
    // message, and tell MainContent a project now exists.
  const handleCreate = async (fields) => {
    const created = await api('', { method: 'POST', body: JSON.stringify(fields) });
    setShowCreate(false);
    setError('');
    window.dispatchEvent(new Event('projectschange'));
    onProjectCreated?.(created);
  };

  return (
    <div className="mx-[clamp(20px,4vw,56px)] mb-10 flex flex-col items-center gap-7 px-6 py-12 text-center">
      <div
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-[14px] bg-[var(--accent-bg)]"
      >
        <FolderIcon size={26} color={DASHBOARD_COLORS.accentGreen} strokeWidth={1.8} />
      </div>

      <div>
        <h2 className="m-0 mb-2 text-[22px] font-semibold text-[var(--text-h)]">
          Let's get your first project started
        </h2>
        <p className="m-0 max-w-[440px] text-[14.5px] leading-[1.6] text-[var(--text)]">
          Your dashboard fills in once you have a project, tasks, and a team to work with. Create one to get going.
        </p>
      </div>

      <button
        type="button"
        onClick={() => setShowCreate(true)}
        className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--accent)] px-[18px] py-2.5 text-sm font-semibold text-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <PlusIcon size={14} color="var(--bg)" />
        Create a project
      </button>

      {error && (
        <p role="alert" className="m-0 text-[13px] text-[var(--danger)]">
          {error}
        </p>
      )}

      <div className="mt-3 grid w-full max-w-[760px] grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5 text-left">
        {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--border)] p-[18px]">
            <div
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-lg bg-[var(--accent-bg)]"
            >
              <Icon size={16} color={DASHBOARD_COLORS.accentGreen} />
            </div>
            <p className="m-0 text-[13.5px] font-semibold text-[var(--text-h)]">{title}</p>
            <p className="m-0 text-[13px] leading-normal text-[var(--text)]">{text}</p>
          </div>
        ))}
      </div>

      {showCreate && (
        <CreateProjectDialog
          onCreate={async (fields) => {
            try {
              await handleCreate(fields);
            } catch (err) {
              setError(err.message);
              throw err;
            }
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}