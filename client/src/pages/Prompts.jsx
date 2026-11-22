// client/src/pages/Prompts.jsx
// The Prompt Library for the project that is open (the one saved as activeProjectId).
// It shows every task of that project that has a prompt written in its "Context / AI Briefing" box.
// Nothing is saved here: prompts are written on the Kanban board, this page only shows and copies them.

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import { api } from '../api/projects';
import { formatDateTime } from '../utils/formatDate';
import { STAGES, taskMarkdown } from '../utils/kanban';
import { filterPrompts, toolOptions } from '../utils/promptView';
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

// Outer part: only works out which project is open. The list below gets key={id}, so
// switching project starts a fresh page (new loading state, new search) without extra reset code.
export default function Prompts() {
  const [active, setActive] = useState(readActiveProject);

  useEffect(() => {
    const refresh = () => setActive(readActiveProject());
    window.addEventListener('activeprojectchange', refresh);
    return () => window.removeEventListener('activeprojectchange', refresh);
  }, []);

  return <PromptLibrary key={active.id} projectId={active.id} fallbackName={active.name} />;
}

function PromptLibrary({ projectId, fallbackName }) {
  const [data, setData] = useState(null); // { projectName, prompts, stats } from the server
  const [loading, setLoading] = useState(Boolean(projectId));
  const [error, setError] = useState('');
  const [message, setMessage] = useState(''); // read out by screen readers
  const [search, setSearch] = useState('');
  const [tool, setTool] = useState('all');

  // Load the prompts once when the page opens.
  useEffect(() => {
    if (!projectId) return undefined;
    const controller = new AbortController();
    api(`/${projectId}/prompts`, { signal: controller.signal })
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId]);

  // Copies one prompt as Markdown, using the same function as the "Copy as Markdown" button on the board.
  const handleCopy = async (prompt) => {
    setError('');
    try {
      await navigator.clipboard.writeText(taskMarkdown(prompt));
      setMessage(`Copied "${prompt.title}" as Markdown.`);
    } catch {
      setError('Could not copy. Check the clipboard permission of the browser and try again.');
    }
  };

  const projectName = data ? data.projectName : fallbackName;
  const visible = data ? filterPrompts(data.prompts, { search, tool }) : [];
  const statusLabel = (status) => STAGES.find((stage) => stage.id === status)?.label || status;

  return (
    <div className="projects-page mx-auto w-full max-w-6xl px-8 py-8">
      <Breadcrumb
        trail={[
          { label: 'Home', onClick: goTo('#home') },
          { label: 'Projects', onClick: goTo('#projects') },
          { label: projectName, onClick: goTo('#kanban') },
          { label: 'Prompt Library' },
        ]}
      />
      <h1>Prompt library</h1>
      {data && (
        <p className="project-meta">
          {data.stats.withPrompts} of {data.stats.totalTasks} {data.stats.totalTasks === 1 ? 'task has' : 'tasks have'} a prompt saved.
        </p>
      )}

      {data && data.prompts.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            <label htmlFor="prompt-search" className="sr-only">Search prompts by task title or prompt text</label>
            <input
              id="prompt-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search prompts"
              className={`${control} w-full`}
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="prompt-tool">AI tool</label>
            <select id="prompt-tool" value={tool} onChange={(event) => setTool(event.target.value)} className={control}>
              {toolOptions(data.stats.byTool).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* role="status" and role="alert" make screen readers announce changes */}
      <p role="status" className="sr-only">{message}</p>
      {error && <p role="alert" className="page-note text-[var(--danger)]">{error}</p>}

      {!projectId && <p className="page-note">No project is open. Pick one on the Projects page first.</p>}
      {loading && <p role="status" className="page-note">Loading prompts…</p>}
      {data && data.prompts.length === 0 && (
        <p className="page-note">
          No prompts yet. Write one in the "Context / AI Briefing" box of a task on the Kanban board and it will show up here.
        </p>
      )}
      {data && data.prompts.length > 0 && visible.length === 0 && (
        <p role="status" className="page-note">No prompts match your search.</p>
      )}

      <ul aria-label="Prompts" className="m-0 mt-6 list-none p-0">
        {visible.map((prompt) => (
          <li key={prompt.taskId} className="border-b border-[var(--border)] py-5 first:pt-0 last:border-b-0 last:pb-0">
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
              {statusLabel(prompt.status)} · {prompt.type === 'bug' ? 'Bug' : 'Feature'}
              {prompt.updatedAt && (
                <>
                  {' '}· Saved <time dateTime={prompt.updatedAt}>{formatDateTime(prompt.updatedAt)}</time>
                </>
              )}
            </p>
            {/* details / summary is built into the browser, so it already works with the keyboard */}
            <details className="mt-2">
              <summary className={`cursor-pointer text-[var(--accent)] ${focusRing}`}>
                Show prompt<span className="sr-only"> for {prompt.title}</span>
              </summary>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-3 font-mono text-xs text-[var(--text-h)]">
                {prompt.context}
              </pre>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}