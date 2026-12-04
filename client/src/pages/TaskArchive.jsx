// client/src/pages/TaskArchive.jsx
// The Task Archive of the project that is open (the one saved as activeProjectId).
// Finished tasks can be archived here (all Done tasks at once), or one at a time with the Archive button
// in the task dialog on the board (Fontaine's). They disappear from the Kanban board.
// Each archived task can be restored to the board, or deleted for good (with its prompts and comments).
// The server says which buttons a person may use (canRestore / canDelete), so an observer only sees the tasks.
// Laid out like the Prompt Library: breadcrumb, title, and a panel with the search / filter / sort bar and a grid of cards.

import { useEffect, useState } from 'react';
import ArchivedTaskCard from '../components/ArchivedTaskCard';
import ConfirmNameDialog from '../components/ConfirmNameDialog';
import PromptFilterBar from '../components/PromptFilterBar';
import { api } from '../api/projects';
import { notify } from '../utils/toasts.js';
import { usePreferences } from '../utils/preferences';
import { SORT_FIELDS, archiveFilterGroups, filterArchivedTasks, sortArchivedTasks } from '../utils/archiveView';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const buttonClass = `min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] disabled:opacity-60 ${focusRing}`;
const link = `rounded-sm hover:text-[var(--text-h)] hover:underline ${focusRing}`;
const note = 'm-0 px-4 py-6 text-xs text-[var(--text)]'; // the messages inside the panel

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
  const [data, setData] = useState(null); // { projectName, tasks, eligibleToArchive, canArchive } from the server
  const [loading, setLoading] = useState(Boolean(projectId));
  const [busy, setBusy] = useState(false); // true while a request runs, so buttons cannot be pressed twice
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({}); // like { type: 'bug', tool: 'Claude' }
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [deleting, setDeleting] = useState(null); // the task the delete popup is open for
  const [prefs] = usePreferences(); // fixed or fluid page width, like the Tasks pages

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

  // After a change we load the archive again so the page matches the server.
  // taskschange makes the dashboard and the other task pages refresh their numbers.
  const afterChange = async (successMessage) => {
    setData(await api(`/${projectId}/archive`));
    setMessage(successMessage);
    notify(successMessage);
    window.dispatchEvent(new Event('taskschange'));
    window.dispatchEvent(new Event('projectschange'));
  };

  const run = async (request, successMessage) => {
    setError('');
    setBusy(true);
    try {
      const result = await request();
      await afterChange(typeof successMessage === 'function' ? successMessage(result) : successMessage);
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
      (result) => `Archived ${result.archivedCount} ${result.archivedCount === 1 ? 'task' : 'tasks'}.`,
    );

  const restoreTask = (task) =>
    run(() => api(`/${projectId}/archive/${task.taskId}/restore`, { method: 'PATCH' }), `${task.title} restored to the board.`);

  // Deleting runs inside the confirm popup, which shows the error itself, so this one throws on failure.
  const deleteTask = async () => {
    await api(`/${projectId}/archive/${deleting.taskId}`, { method: 'DELETE' });
    await afterChange(`${deleting.title} deleted.`);
    setDeleting(null);
  };

  const changeFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const clearFilters = () => {
    setSearch('');
    setFilters({});
  };

  const projectName = data ? data.projectName : fallbackName;
  const hasFilters = Boolean(search.trim()) || Object.values(filters).some(Boolean);
  const visible = data
    ? sortArchivedTasks(filterArchivedTasks(data.tasks, { search, ...filters }), sortBy, sortDir)
    : [];
  const shownCount = hasFilters && data ? `${visible.length} of ${data.tasks.length}` : data ? data.tasks.length : 0;
  const trail = [
    { label: 'Home', href: '#home' },
    { label: 'Projects', href: '#projects' },
    { label: projectName, href: '#kanban' },
  ];

  return (
    <div className="p-4 md:p-6">
      <section
        aria-labelledby="archive-heading"
        className={`mx-auto w-full space-y-6 text-left ${prefs.layoutWidth === 'fluid' ? 'max-w-full' : 'max-w-6xl'}`}
      >
        <div className="space-y-3">
          <nav aria-label="Archived Tasks breadcrumb">
            <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
              {trail.map((item) => (
                <li key={item.label} className="flex items-center gap-1.5">
                  <a href={item.href} className={link}>{item.label}</a>
                  <span aria-hidden="true">/</span>
                </li>
              ))}
              <li>
                <span aria-current="page" className="font-semibold text-[var(--text-h)]">Archived Tasks</span>
              </li>
            </ol>
          </nav>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 id="archive-heading" className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]">
                Archived Tasks
              </h1>
              {data && (
                <p className="mt-1 text-xs text-[var(--text)]">
                  Archived tasks are hidden from the Kanban board. Restore brings a task back. Delete removes it for good, with its prompts and comments.
                </p>
              )}
            </div>
            {data && data.canArchive && (
              <button type="button" onClick={archiveDoneTasks} disabled={busy || data.eligibleToArchive === 0} className={buttonClass}>
                Archive completed tasks ({data.eligibleToArchive})
              </button>
            )}
          </div>

          {data && data.tasks.length > 0 && (
            <div className="border-b border-[var(--border)]">
              <h2 className="!m-0 -mb-px inline-flex min-h-10 items-center gap-2 border-b-2 border-[var(--text-h)] px-3 py-2 !text-xs !font-semibold text-[var(--text-h)]">
                Archived tasks
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--social-bg)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums">
                  {shownCount}
                </span>
              </h2>
            </div>
          )}

          <div className="overflow-visible rounded-md border border-[var(--border)] bg-[var(--bg)]">
            {data && data.tasks.length > 0 && (
              <div className="flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--code-bg)] p-2.5 lg:flex-row lg:items-center">
                <PromptFilterBar
                  noun="archived tasks"
                  idPrefix="archive"
                  search={search}
                  onSearch={setSearch}
                  searchLabel="Search archived tasks by title or description"
                  groups={archiveFilterGroups(data.tasks)}
                  filters={filters}
                  onFilter={changeFilter}
                  onClear={clearFilters}
                  sortFields={SORT_FIELDS}
                  sortBy={sortBy}
                  onSortBy={setSortBy}
                  sortDir={sortDir}
                  onSortDir={setSortDir}
                />
              </div>
            )}

            {/* role="status" and role="alert" make screen readers announce changes */}
            <p role="status" className="sr-only">{message}</p>
            {error && <p role="alert" className={`${note} text-[var(--danger)]`}>{error}</p>}

            {!projectId && <p className={note}>No project is open. Pick one on the Projects page first.</p>}
            {loading && <p role="status" className={note}>Loading the archive…</p>}
            {data && data.tasks.length === 0 && (
              <p className={note}>
                No archived tasks yet. Move tasks to Done on the Kanban board, then use "Archive completed tasks" to put them here.
              </p>
            )}
            {data && data.tasks.length > 0 && visible.length === 0 && (
              <p role="status" className={note}>No archived tasks match your search and filters.</p>
            )}

            {visible.length > 0 && (
              <ul aria-label="Archived tasks" className="m-0 grid list-none gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((task) => (
                  <li key={task.taskId} className="flex min-w-0">
                    <ArchivedTaskCard task={task} busy={busy} onRestore={restoreTask} onDelete={setDeleting} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {deleting && (
          <ConfirmNameDialog
            title="Delete this task?"
            message={`"${deleting.title}" will be deleted for good, together with its prompts and comments. This cannot be undone.`}
            phrase="delete"
            confirmLabel="Delete task"
            danger
            onConfirm={deleteTask}
            onClose={() => setDeleting(null)}
          />
        )}
      </section>
    </div>
  );
}