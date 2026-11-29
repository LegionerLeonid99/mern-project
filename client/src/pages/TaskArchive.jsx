// client/src/pages/TaskArchive.jsx
// The Task Archive of the project that is open (the one saved as activeProjectId).
// Finished tasks can be archived here (all Done tasks at once), or one at a time with the Archive button
// in the task dialog on the board (Fontaine's). They disappear from the Kanban board, but nothing is deleted,
// and Restore puts a task back. Same layout and the same "which project is open" idea as the Prompt Library.

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import { api } from '../api/projects';
import { formatDateTime } from '../utils/formatDate';
import { STAGES } from '../utils/kanban';
import { filterArchivedTasks } from '../utils/archiveView';
import { notify } from '../utils/toasts.js';
import './Projects.css'; // the page reuses the scoped styles of the Projects page

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const buttonClass = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] disabled:opacity-60 ${focusRing}`;

const goTo = (hash) => () => {
  window.location.hash = hash;
};

// The project the other pages use. Projects.jsx saves it when a project is opened.
function readActiveProject() {
  try {
    return {
      id: localStorage.getItem('activeProjectId') || '',
      name: localStorage.getItem('activeProjectName') || 'Project',
    };
  } catch {
    return { id: '', name: 'Project' };
  }
}

// Outer part: only works out which project is open. The page below gets key={id}, so
// switching project starts a fresh page (new loading state, new search) without extra reset code.
export default function TaskArchive() {
  const [active, setActive] = useState(readActiveProject);

  useEffect(() => {
    const refresh = () => setActive(readActiveProject());
    window.addEventListener('activeprojectchange', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener('hashchange', refresh);
    return () => {
      window.removeEventListener('activeprojectchange', refresh);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('hashchange', refresh);
    };
  }, []);

  return <ArchivePage key={active.id} projectId={active.id} fallbackName={active.name} />;
}

function ArchivePage({ projectId, fallbackName }) {
  const [data, setData] = useState(null); // { projectName, tasks, eligibleToArchive } from the server
  const [loading, setLoading] = useState(Boolean(projectId));
  const [busy, setBusy] = useState(false); // true while archiving or restoring, so buttons cannot be pressed twice
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState('');

  // Load the archive once when the page opens.
  useEffect(() => {
    if (!projectId) return undefined;
    const controller = new AbortController();
    api(`/${projectId}/archive`, { signal: controller.signal })
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId]);

  // Runs an archive or restore request, then loads the archive again so the page matches the server.
  // taskschange makes the dashboard and the other task pages refresh their numbers.
  const run = async (request, successMessage) => {
    setError('');
    setBusy(true);
    try {
      const result = await request();
      setData(await api(`/${projectId}/archive`));
      const successText = typeof successMessage === 'function' ? successMessage(result) : successMessage;
      setMessage(successText);
      notify(successText);
      window.dispatchEvent(new Event('taskschange'));
      window.dispatchEvent(new Event('projectschange'));
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const archiveDoneTasks = () =>
    run(
      () => api(`/${projectId}/archive`, { method: 'POST' }),
      (result) => `Archived ${result.archivedCount} ${result.archivedCount === 1 ? 'task' : 'tasks'}.`
    );

  const restoreTask = (task) =>
    run(() => api(`/${projectId}/archive/${task.taskId}/restore`, { method: 'PATCH' }), `${task.title} restored to the board.`);

  const projectName = data ? data.projectName : fallbackName;
  const visible = data ? filterArchivedTasks(data.tasks, search) : [];
  const statusLabel = (status) => STAGES.find((stage) => stage.id === status)?.label || status;

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      <Breadcrumb
        trail={[
          { label: 'Home', onClick: goTo('#home') },
          { label: 'Projects', onClick: goTo('#projects') },
          { label: projectName, onClick: goTo('#kanban') },
          { label: 'Task Archive' },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Task archive</h1>
        {data && (
          <button type="button" onClick={archiveDoneTasks} disabled={busy || data.eligibleToArchive === 0} className={buttonClass}>
            Archive completed tasks ({data.eligibleToArchive})
          </button>
        )}
      </div>
      {data && (
        <p className="project-meta">
          Showing archived tasks for {projectName}. Archiving hides the Done tasks from the Kanban board. Nothing is deleted, and Restore brings a task back.
        </p>
      )}

      {data && data.tasks.length > 0 && (
        <div className="mt-5">
          <label htmlFor="archive-search" className="sr-only">Search archived tasks by title or description</label>
          <input
            id="archive-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search archived tasks"
            className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
          />
        </div>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {!projectId && <p className="page-note">No project is open. Pick one on the Projects page first.</p>}
      {loading && <p role="status" className="page-note">Loading the archive…</p>}
      {data && data.tasks.length === 0 && (
        <p className="page-note">
          No archived tasks yet. Move tasks to Done on the Kanban board, then use "Archive completed tasks" to put them here.
        </p>
      )}
      {data && data.tasks.length > 0 && visible.length === 0 && (
        <p role="status" className="page-note">No archived tasks match "{search}".</p>
      )}

      <ul aria-label="Archived tasks" className="m-0 mt-6 list-none p-0">
        {visible.map((task) => (
          <li key={task.taskId} className="border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-strong)] pb-1">
              <span className="break-words text-base text-[var(--text-h)]">{task.title}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => restoreTask(task)}
                aria-label={`Restore ${task.title}`}
                className={buttonClass}
              >
                Restore
              </button>
            </div>
            <p className="project-meta">
              {statusLabel(task.status)} · {task.type === 'bug' ? 'Bug' : 'Feature'}
              {task.archivedAt ? (
                <>
                  {' '}· Last changed <time dateTime={task.archivedAt}>{formatDateTime(task.archivedAt)}</time>
                </>
              ) : null}
            </p>
            {task.description && <p className="project-description">{task.description}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}