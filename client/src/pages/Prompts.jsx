// client/src/pages/Prompts.jsx
// The Prompt Library. It shows the prompt records that are saved on the Kanban tasks (the AI Context / Briefing),
// as a grid of cards. A card shows a short preview, and View opens the whole record in a popup.
// The page is laid out like the Tasks pages (breadcrumb, title, a panel with the search / filter / sort bar on top),
// so the workspace looks the same everywhere.
// Two scopes use this same page:
//   the project that is open (#prompts, opened from a project's popup), and
//   all the projects the user is a member of (#allprompts, opened from the sidebar, see AllPrompts.jsx).
// Nothing is saved here: records are written on the Kanban board, this page only shows and copies them.

import { useEffect, useState } from 'react';
import PromptCard from '../components/PromptCard';
import PromptDialog from '../components/PromptDialog';
import PromptFilterBar from '../components/PromptFilterBar';
import ConfirmNameDialog from '../components/ConfirmNameDialog';
import { api } from '../api/projects';
import { loadAllPrompts } from '../api/prompts';
import { deleteTaskPromptRecord } from '../api/tasks';
import { getSession } from '../api/auth';
import useCopy from '../utils/useCopy';
import { usePreferences } from '../utils/preferences';
import {
  SORT_FIELDS,
  filterPrompts,
  outcomeOptions,
  projectOptions,
  sortPrompts,
  toolOptions,
} from '../utils/promptView';


const link =
  'rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';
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
  const [filters, setFilters] = useState({}); // the chosen filters, like { tool: 'Claude', outcome: 'worked' }
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [viewingId, setViewingId] = useState(null); // the record shown in the popup
  const [deleting, setDeleting] = useState(null); // the prompt the delete popup is open for
  const [notice, copy] = useCopy();
  const [prefs] = usePreferences(); // fixed or fluid page width, like the Tasks pages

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

  // Deletes one prompt with Fontaine's route (the server checks again that this person may). It throws on
  // failure, so the confirm popup can show the message. Then the list is loaded again, so the numbers stay right.
  const deletePrompt = async () => {
    await deleteTaskPromptRecord(deleting.projectId, deleting.taskId, deleting.recordId);
    setData(await (isAll ? loadAllPrompts() : api(`/${projectId}/prompts`)));
    setDeleting(null);
    window.dispatchEvent(new Event('taskschange'));
  };

  // Sets one filter. An empty value takes that filter off again.
  const changeFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));

  const clearFilters = () => {
    setSearch('');
    setFilters({});
  };

  const projectName = data && data.projectName ? data.projectName : fallbackName;
  const hasFilters = Boolean(search.trim()) || Object.values(filters).some(Boolean);
  const visible = data
    ? sortPrompts(
        filterPrompts(data.prompts, {
          search,
          tool: filters.tool || 'all',
          outcome: filters.outcome || 'all',
          project: filters.project || 'all',
          assignee: filters.assignee || '',
        }),
        sortBy,
        sortDir,
      )
    : [];

  // What the "+ Filter" menu offers. "All ..." is left out: taking the chip off does the same.
  const withoutAll = (options) => options.filter((option) => option.value !== 'all');
  const filterGroups = [
    ...(isAll && data && data.projects.length > 1
      ? [{ key: 'project', label: 'Project', options: withoutAll(projectOptions(data.projects, data.prompts)) }]
      : []),
    ...(data
      ? [
          { key: 'tool', label: 'AI tool', options: withoutAll(toolOptions(data.stats.byTool)) },
          { key: 'outcome', label: 'Outcome', options: withoutAll(outcomeOptions(data.stats.byOutcome)) },
        ]
      : []),
    ...(isAll ? [{ key: 'assignee', label: 'Assignee', options: [{ value: myEmail, label: 'Assigned to me' }] }] : []),
  ];
  const viewing = data ? data.prompts.find((prompt) => prompt.entryId === viewingId) : null;

  // The path at the top, like the Tasks pages: links to the pages above, then the current page.
  const trail = isAll
    ? [{ label: 'Your work', href: '#home' }]
    : [
        { label: 'Your work', href: '#home' },
        { label: 'Projects', href: '#projects' },
        { label: projectName, href: '#kanban' },
      ];
  const shownCount = hasFilters && data ? `${visible.length} of ${data.prompts.length}` : data ? data.prompts.length : 0;

  return (
    <div className="p-4 md:p-6">
      <section
        aria-labelledby="prompts-heading"
        className={`mx-auto w-full space-y-6 text-left ${prefs.layoutWidth === 'fluid' ? 'max-w-full' : 'max-w-6xl'}`}
      >
        <div className="space-y-3">
          <nav aria-label="Prompt library breadcrumb">
            <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
              {trail.map((item) => (
                <li key={item.label} className="flex items-center gap-1.5">
                  <a href={item.href} className={link}>{item.label}</a>
                  <span aria-hidden="true">/</span>
                </li>
              ))}
              <li>
                <span aria-current="page" className="font-semibold text-[var(--text-h)]">Prompt library</span>
              </li>
            </ol>
          </nav>

          <div>
            <h1 id="prompts-heading" className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]">
              Prompt library
            </h1>
            {data && (
              <p className="mt-1 text-xs text-[var(--text)]">
                {data.stats.totalEntries} {data.stats.totalEntries === 1 ? 'record' : 'records'} from {data.stats.withPrompts} of {data.stats.totalTasks} {data.stats.totalTasks === 1 ? 'task' : 'tasks'}
                {isAll && ` across ${data.projects.length} ${data.projects.length === 1 ? 'project' : 'projects'}`}.
                {' '}Add or edit them in the AI Context box of a task on the Kanban board.
              </p>
            )}
          </div>

          {/* The heading of the list with the number of prompts, in the style of the tabs on the Tasks pages */}
          {data && data.prompts.length > 0 && (
            <div className="border-b border-[var(--border)]">
              <h2 className="!m-0 -mb-px inline-flex min-h-10 items-center gap-2 border-b-2 border-[var(--text-h)] px-3 py-2 !text-xs !font-semibold text-[var(--text-h)]">
                Prompts
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--social-bg)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums">
                  {shownCount}
                </span>
              </h2>
            </div>
          )}

          <div className="overflow-visible rounded-md border border-[var(--border)] bg-[var(--bg)]">
            {data && data.prompts.length > 0 && (
              <div className="flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--code-bg)] p-2.5 lg:flex-row lg:items-center">
                <PromptFilterBar
                  search={search}
                  onSearch={setSearch}
                  searchLabel={`Search prompts by title, briefing, note or author${isAll ? ', or project name' : ''}`}
                  groups={filterGroups}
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
            <p role="status" className={notice.text ? `m-0 px-4 pt-3 text-xs ${notice.error ? 'text-[var(--danger)]' : 'text-[var(--text)]'}` : 'sr-only'}>
              {notice.text}
            </p>
            {error && <p role="alert" className={`${note} text-[var(--danger)]`}>{error}</p>}

            {!canLoad && <p className={note}>No project is open. Pick one on the Projects page first.</p>}
            {loading && <p role="status" className={note}>Loading prompts…</p>}
            {data && data.prompts.length === 0 && (
              <p className={note}>
                {isAll ? 'No prompts yet in any of your projects. ' : 'No prompts yet. '}
                Save a briefing in the AI Context box of a Kanban task and it will show up here.
              </p>
            )}
            {data && data.prompts.length > 0 && visible.length === 0 && (
              <p role="status" className={note}>No prompts match your search and filters.</p>
            )}

            {visible.length > 0 && (
              <ul aria-label="Prompts" className="m-0 grid list-none gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((prompt) => (
                  <li key={prompt.entryId} className="flex min-w-0">
                    <PromptCard prompt={prompt} showProject={isAll} onCopy={copy} onView={setViewingId} onDelete={setDeleting} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {deleting && (
          <ConfirmNameDialog
            title="Delete this prompt?"
            message={`"${deleting.title}" will be removed from the prompt library and from the task it was saved on. This cannot be undone.`}
            phrase="delete"
            confirmLabel="Delete prompt"
            danger
            onConfirm={deletePrompt}
            onClose={() => setDeleting(null)}
          />
        )}
        {viewing && (
          <PromptDialog
            prompt={viewing}
            showProject={isAll}
            onClose={() => setViewingId(null)}
            onDelete={(prompt) => {
              setViewingId(null);
              setDeleting(prompt);
            }}
          />
        )}
      </section>
    </div>
  );
}