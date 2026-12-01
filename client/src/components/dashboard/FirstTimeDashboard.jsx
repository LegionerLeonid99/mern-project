import { useState } from 'react';
import CreateProjectDialog from '../CreateProjectDialog';
import { api } from '../../api/projects';
import { CheckListIcon, ClockIcon, FolderIcon, PlusIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * What a signed-in user with zero projects sees instead of the normal
 * dashboard. The regular dashboard (stat cards, For you, AI context,
 * project progress, upcoming deadlines, activity) is all built around
 * having at least one project to pull data from — showing it empty or
 * full of zeroes to a brand-new account is confusing rather than
 * helpful, so this replaces it with a single, focused "create your
 * first project" call to action instead.
 *
 * MainContent decides whether to render this or the normal dashboard
 * (see the hasProjects check there); this component only renders the
 * empty-state body, not the WelcomeStrip above it.
 */
const HIGHLIGHTS = [
  { icon: CheckListIcon, title: 'Track tasks on a Kanban board', text: 'Move work through stages, assign it, and set deadlines.' },
  { icon: ClockIcon, title: 'See AI context logged on tasks', text: "Keep a record of the prompts and context behind a task's work." },
  { icon: FolderIcon, title: 'Keep deadlines and activity in one place', text: 'Everything that happens across your projects, in one feed.' },
];

export default function FirstTimeDashboard({ onProjectCreated }) {
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');

  // Mirrors Projects.jsx's handleCreate: throws on failure so the dialog
  // can show the message itself, and tells MainContent a project now
  // exists so it can switch away from this empty state.
  const handleCreate = async (fields) => {
    const created = await api('', { method: 'POST', body: JSON.stringify(fields) });
    setShowCreate(false);
    setError('');
    window.dispatchEvent(new Event('projectschange'));
    onProjectCreated?.(created);
  };

  return (
    <div style={{ margin: '0 clamp(20px, 4vw, 56px) 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28, padding: '48px 24px', textAlign: 'center' }}>
      <div
        aria-hidden="true"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, borderRadius: 14, background: 'var(--accent-bg)' }}
      >
        <FolderIcon size={26} color={DASHBOARD_COLORS.accentGreen} strokeWidth={1.8} />
      </div>

      <div>
        <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary }}>
          Let's get your first project started
        </h2>
        <p style={{ margin: 0, maxWidth: 440, fontSize: 14.5, lineHeight: 1.6, color: DASHBOARD_COLORS.textMuted }}>
          Your dashboard fills in once you have a project, tasks, and a team to work with. Create one to get going.
        </p>
      </div>

      <button
        type="button"
        onClick={() => setShowCreate(true)}
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 8, border: 'none', background: 'var(--accent)', color: 'var(--bg)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
      >
        <PlusIcon size={14} color="var(--bg)" />
        Create a project
      </button>

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, color: DASHBOARD_COLORS.accentRed }}>
          {error}
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 20, width: '100%', maxWidth: 760, marginTop: 12, textAlign: 'left' }}>
        {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
          <div key={title} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 18, borderRadius: 10, border: `1px solid ${DASHBOARD_COLORS.border}` }}>
            <div
              aria-hidden="true"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 8, background: 'var(--accent-bg)' }}
            >
              <Icon size={16} color={DASHBOARD_COLORS.accentGreen} />
            </div>
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: DASHBOARD_COLORS.textPrimary }}>{title}</p>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: DASHBOARD_COLORS.textMuted }}>{text}</p>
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