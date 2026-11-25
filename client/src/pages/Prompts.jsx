// client/src/pages/Prompts.jsx
// The Prompt Library. It shows saved prompt records plus legacy task context entries.
// Two scopes use this same page:
//   the project that is open (#prompts, opened from a project's popup), and
//   all the projects the user is a member of (#allprompts, opened from the sidebar, see AllPrompts.jsx).
// Nothing is saved here: prompts are written on the Kanban board, this page only shows and copies them.

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import { api } from '../api/projects';
import { loadAllPrompts } from '../api/prompts';
import { getSession } from '../api/auth';
import { formatDateTime } from '../utils/formatDate';
import { STAGES } from '../utils/kanban';
import {
  OUTCOME_LABELS,
  filterPrompts,
  outcomeOptions,
  projectOptions,
  promptRecordMarkdown,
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
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState('');
  const [tool, setTool] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [project, setProject] = useState('all'); // only used when isAll
  const [onlyMine, setOnlyMine] = useState(false); // only used when isAll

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

  // Copies this library entry only, including the record's saved context snapshot.
  const handleCopy = async (prompt) => {
    setError('');
    try {
      await navigator.clipboard.writeText(promptRecordMarkdown(prompt));
      setMessage(`Copied "${prompt.title}" as Markdown.`);
    } catch {
      setError('Could not copy. Check the clipboard permission of the browser and try again.');
    }
  };

  const projectName = data && data.projectName ? data.projectName : fallbackName;
  const visible = data
    ? filterPrompts(data.prompts, { search, tool, outcome, project, assignee: onlyMine ? myEmail : '' })
    : [];
  const statusLabel = (status) => STAGES.find((stage) => stage.id === status)?.label || status;

  const trail = isAll
    ? [{ label: 'Home', onClick: goTo('#home') }, { label: 'Prompt Library' }]
    : [
        { label: 'Home', onClick: goTo('#home') },
        { label: 'Projects', onClick: goTo('#projects') },
        { label: projectName, onClick: goTo('#kanban') },
        { label: 'Prompt Library' },
      ];

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      <Breadcrumb trail={trail} />
      <h1>{isAll ? 'Prompt library, all projects' : 'Prompt library'}</h1>
      {data && (
        <p className="project-meta">
          {data.stats.totalEntries} {data.stats.totalEntries === 1 ? 'entry' : 'entries'} from {data.stats.withPrompts} of {data.stats.totalTasks} {data.stats.totalTasks === 1 ? 'task' : 'tasks'}
          {isAll && ` across ${data.projects.length} ${data.projects.length === 1 ? 'project' : 'projects'}`}.
        </p>
      )}

      {data && data.prompts.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            <label htmlFor="prompt-search" className="sr-only">
              Search prompts by task title, context, prompt or note{isAll ? ', or project name' : ''}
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
        </div>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {!canLoad && <p className="page-note">No project is open. Pick one on the Projects page first.</p>}
      {loading && <p role="status" className="page-note">Loading prompts…</p>}
      {data && data.prompts.length === 0 && (
        <p className="page-note">
          {isAll
            ? 'No prompts yet in any of your projects. '
            : 'No prompts yet. '}
          Save an AI prompt record on a Kanban task and it will show up here.
        </p>
      )}
      {data && data.prompts.length > 0 && visible.length === 0 && (
        <p role="status" className="page-note">No prompts match your search and filters.</p>
      )}

      <ul aria-label="Prompts" className="m-0 mt-6 list-none p-0">
        {visible.map((prompt) => (
          <li key={prompt.entryId} className="border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-strong)] pb-1">
              <span className="break-words text-base text-[var(--text-h)]">{prompt.title}</span>
              <div className="flex items-center gap-3">
                <span className="rounded-md border border-[var(--border-strong)] px-2 text-xs">
                  {prompt.tool || 'No tool set'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(prompt)}
                  aria-label={`Copy ${prompt.title} as Markdown`}
                  className={`min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`}
                >
                  Copy as Markdown
                </button>
              </div>
            </div>
            <p className="project-meta">
              {isAll && <>{prompt.projectName} · </>}
              {statusLabel(prompt.status)} · {prompt.type === 'bug' ? 'Bug' : 'Feature'}
              {' '}· {prompt.outcome ? OUTCOME_LABELS[prompt.outcome] || prompt.outcome : 'Context only'}
              {' '}· {prompt.authorName || 'Author unavailable'}
              {prompt.savedAt && (
                <>
                  {' '}· Saved <time dateTime={prompt.savedAt}>{formatDateTime(prompt.savedAt)}</time>
                </>
              )}
            </p>
            {/* details / summary is built into the browser, so it already works with the keyboard */}
            <details className="mt-2">
              <summary className={`cursor-pointer text-[var(--accent)] ${focusRing}`}>
                Show context<span className="sr-only"> for {prompt.title}</span>
              </summary>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-3 font-mono text-xs text-[var(--text-h)]">
                {prompt.contextSnapshot}
              </pre>
            </details>
            {prompt.prompt && (
              <details className="mt-2">
                <summary className={`cursor-pointer text-[var(--accent)] ${focusRing}`}>
                  Show prompt<span className="sr-only"> for {prompt.title}</span>
                </summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-3 font-mono text-xs text-[var(--text-h)]">
                  {prompt.prompt}
                </pre>
              </details>
            )}
            {prompt.note && <p className="project-meta">Note: {prompt.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
