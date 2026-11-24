/**
 * client/src/pages/Archived.jsx — the Archived projects page (#archived hash route).
 * Lists projects the user archived and offers a one-click Restore that sends
 * PATCH /api/projects/:id { archived:false }, dropping the project back at the
 * bottom of the Projects list. Search box + newest/oldest sort are client-side
 * only — they change the view, never the stored `order`. Reuses Projects.css for
 * the shared card/list look and Breadcrumb for navigation. Data comes from
 * GET /api/projects/archived through the api() helper (client/src/api/projects.js).
 *
 * Original note (from the author): The Archived page: lists the projects that were
 * archived and lets you restore them. There is no reordering here. The sort only
 * changes how the list is shown.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-20 (origin branch ProjectsSprint2-Gustas, commit "feat(projects): add the Archived page, a type-to-confirm dialog and tested sort and filter rules")
 * Contributors: Gustas Jarusevicius (2), c24059454 (1, merge) | total commits: 3
 *   2026-11-22 Gustas Jarusevicius: "refactor(projects): review fixes and Home breadcrumbs"
 */

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import { api } from '../api/projects';
import { formatDate, formatDateTime } from '../utils/formatDate';
import './Projects.css';

// Shared focus-ring utility class (WCAG 2.4.13 focus appearance) applied to every
// control on this page so keyboard focus is always visible against theme surfaces.
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

export default function Archived() {
  // ---- State -----------------------------------------------------------------
  const [projects, setProjects] = useState([]);   // archived projects from the API
  const [loading, setLoading] = useState(true);   // first fetch in flight
  const [error, setError] = useState('');         // fetch/restore failure message
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState(''); // what is typed in the search box
  const [sort, setSort] = useState('newest'); // 'newest' or 'oldest' (by the day it was archived)

  // Load the archived projects once when the page opens.
  // GET /api/projects/archived — owner sees archived projects they belong to.
  useEffect(() => {
    api('/archived')
      .then(setProjects)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // Restore: the project goes back to the bottom of the Projects page.
  // On success the row is removed from local state (the list only holds archived
  // items), a screen-reader status message is set, and a 'projectschange' event
  // wakes the sidebar/Projects page so the restored project reappears there.
  const handleRestore = async (id) => {
    setError('');
    try {
      await api(`/${id}`, { method: 'PATCH', body: JSON.stringify({ archived: false }) });
      setProjects(projects.filter((p) => p.id !== id));
      setMessage('Project restored.');
      window.dispatchEvent(new Event('projectschange'));
    } catch (err) {
      setError(err.message);
    }
  };

  // Newest or oldest archived first. Projects archived before we saved the date have none, so they count as oldest.
  // Missing archivedAt => epoch 0 => sorts last under "newest", first under "oldest".
  const archivedTime = (project) => (project.archivedAt ? new Date(project.archivedAt).getTime() : 0);
  // Derived view: filter by name (case-insensitive substring) then sort. Computed
  // on every render so typing/selecting reorders instantly with no server round-trip.
  const sortedProjects = projects
    .filter((project) => project.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) =>
      sort === 'newest' ? archivedTime(b) - archivedTime(a) : archivedTime(a) - archivedTime(b)
    );

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      {/* ---- Header: breadcrumb back to Projects + page title ---- */}
      <Breadcrumb
        trail={[{ label: 'Projects', onClick: () => (window.location.hash = '#projects') }, { label: 'Archived' }]}
      />
      <h1>Archived projects</h1>

      {/* ---- Filter bar: search box + sort select (only when there is something to filter) ---- */}
      {projects.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            {/* Visible-for-SR-only label: input is findable by name, keeps layout slim (WCAG 3.3.2) */}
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
          {/* Sort control only makes sense with more than one row to order. */}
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
      {/* message = quiet success feedback ("Project restored."); error = assertive failure. */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {/* ---- State messages: loading / nothing archived yet / search matched nothing ---- */}
      {loading && <p role="status" className="page-note">Loading archived projects…</p>}
      {!loading && projects.length === 0 && !error && (
        <p className="page-note">Nothing is archived. Use Archive in "Manage Projects" to put a finished project here.</p>
      )}

      {!loading && projects.length > 0 && sortedProjects.length === 0 && (
        <p role="status" className="page-note">No archived projects match "{search}".</p>
      )}

      {/* ---- Archived project rows: name + Restore button + archive/creation dates + member count + description ---- */}
      <ul aria-label="Archived projects" className="m-0 mt-6 list-none p-0">
        {sortedProjects.map((project) => (
          <li key={project.id} className="border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-strong)] pb-1">
              <span className="text-base text-[var(--text-h)]">{project.name}</span>
              {/* aria-label names the target so a list of identical "Restore" buttons
                  stays distinguishable out of visual context (WCAG 2.4.6). */}
              <button
                type="button"
                onClick={() => handleRestore(project.id)}
                aria-label={`Restore ${project.name}`}
                className={`min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`}
              >
                Restore
              </button>
            </div>
            {/* Meta line: archived date (falls back to "Archived earlier" for rows
                archived before archivedAt tracking existed), creation date, member
                count with correct singular/plural, then the description or a muted
                placeholder. <time> + dateTime gives machines the exact instant. */}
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