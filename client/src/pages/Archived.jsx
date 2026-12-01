// client/src/pages/Archived.jsx
// The Archived page: lists the projects that were archived and lets you restore them.
// There is no reordering here. The sort only changes how the list is shown.

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import { api } from '../api/projects';
import { notify } from '../utils/toasts.js';
import { formatDate, formatDateTime } from '../utils/formatDate';
import './Projects.css';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

const goTo = (hash) => () => {
  window.location.hash = hash;
};

export default function Archived() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false); // true while a restore is running, so it cannot be pressed twice
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState(''); // what is typed in the search box
  const [sort, setSort] = useState('newest'); // 'newest' or 'oldest' (by the day it was archived)

  // Load the archived projects once when the page opens.
  useEffect(() => {
    let cancelled = false; // becomes true if the page is closed before the server answers
    api('/archived')
      .then((list) => {
        if (!cancelled) setProjects(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Restore: the project goes back to the bottom of the Projects page.
  const handleRestore = async (project) => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await api(`/${project.id}`, { method: 'PATCH', body: JSON.stringify({ archived: false }) });
      setProjects((current) => current.filter((p) => p.id !== project.id));
      setMessage(`${project.name} restored.`);
      notify(`${project.name} restored.`);
      window.dispatchEvent(new Event('projectschange'));
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // Newest or oldest archived first. Projects archived before we saved the date have none, so they count as oldest.
  const archivedTime = (project) => (project.archivedAt ? new Date(project.archivedAt).getTime() : 0);
  const sortedProjects = projects
    .filter((project) => project.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) =>
      sort === 'newest' ? archivedTime(b) - archivedTime(a) : archivedTime(a) - archivedTime(b)
    );

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      <Breadcrumb
        trail={[
          { label: 'Home', onClick: goTo('#home') },
          { label: 'Projects', onClick: goTo('#projects') },
          { label: 'Archived' },
        ]}
      />
      <h1>Archived projects</h1>

      {projects.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            <label htmlFor="archived-search" className="sr-only">Search archived projects by name</label>
            <input
              id="archived-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search archived projects"
              className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
            />
          </div>
          {projects.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="archived-sort">Sort by</label>
              <select
                id="archived-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`}
              >
                <option value="newest">Newest archived first</option>
                <option value="oldest">Oldest archived first</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {loading && <p role="status" className="page-note">Loading archived projects…</p>}
      {!loading && projects.length === 0 && !error && (
        <p className="page-note">Nothing is archived. Use Archive in "Manage Projects" to put a finished project here.</p>
      )}

      {!loading && projects.length > 0 && sortedProjects.length === 0 && (
        <p role="status" className="page-note">No archived projects match "{search}".</p>
      )}

      <ul aria-label="Archived projects" className="m-0 mt-6 list-none p-0">
        {sortedProjects.map((project) => (
          <li key={project.id} className="border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-strong)] pb-1">
              <span className="text-base text-[var(--text-h)]">{project.name}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRestore(project)}
                aria-label={`Restore ${project.name}`}
                className={`min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] disabled:opacity-60 ${focusRing}`}
              >
                Restore
              </button>
            </div>
            <p className="project-meta">
              {project.archivedAt ? (
                <>
                  Archived <time dateTime={project.archivedAt}>{formatDateTime(project.archivedAt)}</time>
                </>
              ) : (
                'Archived earlier'
              )}{' '}
              · Created <time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time> ·{' '}
              {project.members.length} {project.members.length === 1 ? 'member' : 'members'}
            </p>
            <p className="project-description">{project.description || 'No description yet.'}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}