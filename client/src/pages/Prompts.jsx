// client/src/pages/Prompts.jsx
// The Prompt Library. It shows the prompt records that are saved on the Kanban tasks (the AI Context / Briefing),
// as a grid of cards. A card shows a short preview, and View opens the whole record in a popup.
// Two scopes use this same page:
//   the project that is open (#prompts, opened from a project's popup), and
//   all the projects the user is a member of (#allprompts, opened from the sidebar, see AllPrompts.jsx).
// Nothing is saved here: records are written on the Kanban board, this page only shows and copies them.

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import PromptCard from '../components/PromptCard';
import PromptDialog from '../components/PromptDialog';
import { api } from '../api/projects';
import { loadAllPrompts } from '../api/prompts';
import { getSession } from '../api/auth';
import useCopy from '../utils/useCopy';
import {
  SORT_OPTIONS,
  filterPrompts,
  outcomeOptions,
  projectOptions,
  sortPrompts,
  toolOptions,
} from '../utils/promptView';
import './Projects.css'; // the page reuses the scoped styles of the Projects page

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
const control = `min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-[var(--text-h)] ${focusRing}`;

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

// Outer part for the one-project page: only works out which project is open. The library below gets
// key={id}, so switching project starts a fresh page (new loading state, new search) without extra reset code.
export default function Prompts() {
  const [active, setActive] = useState(readActiveProject);

  useEffect(() => {
    const refresh = () => setActive(readActiveProject());
    window.addEventListener('activeprojectchange', refresh);
    return () => window.removeEventListener('activeprojectchange', refresh);
  }, []);

  return <PromptLibrary key={active.id} scope="project" projectId={active.id} fallbackName={active.name} />;
}

// scope is 'project' (one project, needs projectId) or 'all' (every project the user is in).
export function PromptLibrary({ scope, projectId = '', fallbackName = 'Project' }) {
  const isAll = scope === 'all';
  const canLoad = isAll || Boolean(projectId);

  const [data, setData] = useState(null); // { prompts, stats, projects?, projectName? } from the server
  const [loading, setLoading] = useState(canLoad);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tool, setTool] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [project, setProject] = useState('all'); // only used when isAll
  const [onlyMine, setOnlyMine] = useState(false); // only used when isAll
  const [sort, setSort] = useState('newest');
  const [viewingId, setViewingId] = useState(null); // the record shown in the popup
  const [notice, copy] = useCopy();

  // The person who is signed in (the same demo fallback as the server uses when nobody is).
  const myEmail = getSession()?.user?.email || 'demo@example.com';

  // Load the prompts once when the page opens.
  useEffect(() => {
    if (!canLoad) return undefined;
    const controller = new AbortController();
    const request = isAll ? loadAllPrompts(controller.signal) : api(`/${projectId}/prompts`, { signal: controller.signal });
    request
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [canLoad, isAll, projectId]);

  const clearFilters = () => {
    setSearch('');
    setTool('all');
    setOutcome('all');
    setProject('all');
    setOnlyMine(false);
  };

  const projectName = data && data.projectName ? data.projectName : fallbackName;
  const hasFilters = Boolean(search.trim()) || tool !== 'all' || outcome !== 'all' || project !== 'all' || onlyMine;
  const visible = data
    ? sortPrompts(filterPrompts(data.prompts, { search, tool, outcome, project, assignee: onlyMine ? myEmail : '' }), sort)
    : [];
  const viewing = data ? data.prompts.find((prompt) => prompt.entryId === viewingId) : null;

  const trail = isAll
    ? [{ label: 'Home', onClick: goTo('#home') }, { label: 'Prompt Library' }]
    : [
        { label: 'Home', onClick: goTo('#home') },
        { label: 'Projects', onClick: goTo('#projects') },
        { label: projectName, onClick: goTo('#kanban') },
        { label: 'Prompt Library' },
      ];

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <Breadcrumb trail={trail} />
      <h1>{isAll ? 'Prompt library, all projects' : 'Prompt library'}</h1>
      {data && (
        <p className="project-meta">
          {data.stats.totalEntries} {data.stats.totalEntries === 1 ? 'record' : 'records'} from {data.stats.withPrompts} of {data.stats.totalTasks} {data.stats.totalTasks === 1 ? 'task' : 'tasks'}
          {isAll && ` across ${data.projects.length} ${data.projects.length === 1 ? 'project' : 'projects'}`}.
          {' '}Add or edit them in the AI Context box of a task on the Kanban board.
        </p>
      )}

      {data && data.prompts.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            <label htmlFor="prompt-search" className="sr-only">
              Search prompts by title, briefing, note or author{isAll ? ', or project name' : ''}
            </label>
            <input
              id="prompt-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search prompts"
              className={`${control} w-full`}
            />
          </div>
          {isAll && data.projects.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="prompt-project">Project</label>
              <select id="prompt-project" value={project} onChange={(event) => setProject(event.target.value)} className={control}>
                {projectOptions(data.projects, data.prompts).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-2">
            <label htmlFor="prompt-tool">AI tool</label>
            <select id="prompt-tool" value={tool} onChange={(event) => setTool(event.target.value)} className={control}>
              {toolOptions(data.stats.byTool).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="prompt-outcome">Outcome</label>
            <select id="prompt-outcome" value={outcome} onChange={(event) => setOutcome(event.target.value)} className={control}>
              {outcomeOptions(data.stats.byOutcome).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="prompt-sort">Sort by</label>
            <select id="prompt-sort" value={sort} onChange={(event) => setSort(event.target.value)} className={control}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          {isAll && (
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(event) => setOnlyMine(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Assigned to me
            </label>
          )}
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className={`${control} px-3 hover:text-[var(--accent)]`}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className={notice.text ? `page-note ${notice.error ? 'text-[var(--danger)]' : ''}` : 'sr-only'}>
        {notice.text}
      </p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {!canLoad && <p className="page-note">No project is open. Pick one on the Projects page first.</p>}
      {loading && <p role="status" className="page-note">Loading prompts…</p>}
      {data && data.prompts.length === 0 && (
        <p className="page-note">
          {isAll ? 'No prompts yet in any of your projects. ' : 'No prompts yet. '}
          Save a briefing in the AI Context box of a Kanban task and it will show up here.
        </p>
      )}
      {data && data.prompts.length > 0 && visible.length === 0 && (
        <p role="status" className="page-note">No prompts match your search and filters.</p>
      )}
      {data && visible.length > 0 && hasFilters && (
        <p className="project-meta">Showing {visible.length} of {data.prompts.length}.</p>
      )}

      <ul aria-label="Prompts" className="m-0 mt-6 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((prompt) => (
          <li key={prompt.entryId} className="flex min-w-0">
            <PromptCard prompt={prompt} showProject={isAll} onCopy={copy} onView={setViewingId} />
          </li>
        ))}
      </ul>

      {viewing && <PromptDialog prompt={viewing} showProject={isAll} onClose={() => setViewingId(null)} />}
    </div>
  );
}