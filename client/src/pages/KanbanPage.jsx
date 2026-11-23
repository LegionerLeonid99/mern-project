import '../components/kanban/kanban.css';
import { useEffect, useId, useRef, useState } from 'react';
import KanbanBoard from '../components/kanban/KanbanBoard.jsx';
import TaskModal from '../components/kanban/TaskModal.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { EMPTY_FILTERS, STAGES } from '../utils/kanban.js';
import * as api from '../api/tasks.js';
import { filterTasks } from '../utils/taskFilters.js';
import { usePreferences } from '../utils/preferences.js';

const VIEWS = [
  { id: 'board', label: 'Kanban Board' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'milestones', label: 'Milestones' },
];
const headerButtonClass = 'inline-flex h-8 rounded-md border border-[var(--border-strong)] text-[13px] font-semibold sm:h-9';
const filledButtonClass = 'bg-[var(--text-h)] text-[var(--bg)]';

function readView() {
  const [route, query] = window.location.hash.slice(1).split('?');
  const view = new URLSearchParams(query).get('view');
  return route.toLowerCase() === 'kanban' && VIEWS.some(({ id }) => id === view)
    ? view
    : 'board';
}

function KanbanViewControls({ id, view, onSelectView, onAddTask, busy, children }) {
  const tabs = useRef([]);
  const buttonClass = `${headerButtonClass} items-center justify-center px-3.5`;

  function navigateTabs(event, index) {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (index + VIEWS.length - 1) % VIEWS.length; break;
      case 'ArrowRight': next = (index + 1) % VIEWS.length; break;
      case 'Home': next = 0; break;
      case 'End': next = VIEWS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    onSelectView(VIEWS[next].id);
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy || view === 'milestones'}
        onClick={onAddTask}
        className={`${buttonClass} ${filledButtonClass} enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        Add Task
      </button>
      <span aria-hidden="true" className="h-6 border-l border-[var(--border-strong)]" />
      <div role="tablist" aria-label="Project views" className="flex flex-wrap items-center gap-2">
        {VIEWS.map(({ id: key, label }, index) => (
          <button
            key={key}
            ref={(element) => { tabs.current[index] = element; }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-controls={`${id}-panel-${key}`}
            aria-selected={view === key}
            tabIndex={view === key ? 0 : -1}
            onClick={() => onSelectView(key)}
            onKeyDown={(event) => navigateTabs(event, index)}
            className={`${buttonClass} ${view === key ? filledButtonClass : 'bg-[var(--bg)] text-[var(--text-h)] hover:bg-[var(--code-bg)]'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export function KanbanHeading({ projectName, showBreadcrumb }) {
  return (
    <header className="mb-6 space-y-3">
      {showBreadcrumb && (
        <nav aria-label="Kanban breadcrumb">
          <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
            <li>
              <a
                href="#projects"
                className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Projects
              </a>
            </li>
            <li aria-hidden="true">/</li>
            {projectName && (
              <>
                <li>{projectName}</li>
                <li aria-hidden="true">/</li>
              </>
            )}
            <li>
              <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                Kanban Board
              </span>
            </li>
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="!m-0 flex flex-wrap items-baseline gap-x-2 !text-2xl/8 !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]/9">
            <span>Kanban Board</span>
            {projectName && (
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="mr-2 text-[var(--text)]">·</span>
                {projectName}
              </span>
            )}
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">
            Organise project tasks, track deadlines, and see work move through each stage.
          </p>
        </div>
      </div>
    </header>
  );
}

function ProjectSwitcher({ projectId, projects, onSelectProject }) {
  const [open, setOpen] = useState(false);
  const optionsId = useId();
  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event) {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className="relative ml-auto"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={() => setOpen((value) => !value)}
        className={`${headerButtonClass} ${filledButtonClass} items-stretch overflow-hidden shadow-2xs transition-opacity hover:opacity-90`}
      >
        <span className="flex items-center px-3.5">Switch Projects</span>
        <span className="flex w-9 shrink-0 items-center justify-center border-l border-[var(--border-strong)]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      <ul
        id={optionsId}
        hidden={!open}
        aria-label="Projects"
        className="absolute right-0 z-20 mt-1.5 max-h-64 w-56 list-none overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg)] p-0 py-1 shadow-[var(--shadow)]"
      >
        {projects.map((project) => (
          <li key={project.id}>
            <button
              type="button"
              aria-current={project.id === projectId ? 'true' : undefined}
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
                onSelectProject(project.id);
              }}
              className="flex min-h-9 w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)]"
            >
              <span className="min-w-0 break-words">{project.name}</span>
              {project.id === projectId && <span className="text-[var(--accent)]">Current</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Project identity and members belong to the parent project page.
export default function KanbanPage({
  projectId,
  projectName = 'Project',
  members = [],
  projects = [],
  onSelectProject,
  showBreadcrumb = false,
}) {
  if (!projectId) return <p>Select a project to view its Kanban board.</p>;
  return (
    <ProjectKanban
      key={projectId}
      {...{ projectId, projectName, members, projects, onSelectProject, showBreadcrumb }}
    />
  );
}
function ProjectKanban({ projectId, projectName, members, projects, onSelectProject, showBreadcrumb }) {
  const [prefs] = usePreferences();
  const [board, setBoard] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const active = useRef(false);
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [view, setView] = useState(readView);
  const viewId = useId();
  const panelRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    function syncView() {
      setView(readView());
    }
    window.addEventListener('hashchange', syncView);
    return () => window.removeEventListener('hashchange', syncView);
  }, []);

  function selectView(nextView) {
    setView(nextView);
    const [route, query] = window.location.hash.slice(1).split('?');
    if (route.toLowerCase() !== 'kanban') return;
    const params = new URLSearchParams(query);
    params.set('view', nextView);
    window.location.hash = `kanban?${params}`;
  }

  function createTask(status = 'todo') {
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task: null, status });
  }

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    api
      .loadBoard(projectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBoard(data);
          try {
            if (sessionStorage.getItem('kanban_pending_new_task') === '1') {
              sessionStorage.removeItem('kanban_pending_new_task');
              setEditing({ task: null, status: 'todo' });
            }
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [projectId, attempt]);

  useEffect(() => {
    const onNewTaskShortcut = () => {
      if (!board || lock.current) return;
      setFeedback(null);
      setEditing({ task: null, status: 'todo' });
    };
    window.addEventListener('kanban:new-task', onNewTaskShortcut);
    return () => window.removeEventListener('kanban:new-task', onNewTaskShortcut);
  }, [board]);
  async function mutate(operation, confirm) {
    if (lock.current) throw new Error('Please wait for the current save to finish.');
    lock.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await operation();
      if (active.current) confirm(result);
      return result;
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  }
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  function saveTask(fields) {
    const previous = editing.task;
    return mutate(
      () =>
        previous
          ? api.updateTask(projectId, previous.id, fields)
          : api.createTask(projectId, fields),
      (task) => {
        setBoard((current) => ({
          ...current,
          tasks: previous
            ? current.tasks.map((item) => (item.id === task.id ? task : item))
            : [...current.tasks, task],
        }));
        setFeedback({ taskId: task.id, message: previous ? 'Task saved.' : 'Task created.' });
        setEditing(null);
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }
  async function moveTask(id, status) {
    const previous = board.tasks.find((task) => task.id === id);
    if (
      lock.current ||
      !previous ||
      previous.status === status ||
      !STAGES.some((stage) => stage.id === status)
    )
      return;
    try {
      const request = mutate(
        () => api.updateTask(projectId, id, { status }),
        (task) => {
          setBoard((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (item.id === id ? task : item)),
          }));
          setFeedback({
            taskId: id,
            message: `Moved to ${STAGES.find((stage) => stage.id === task.status)?.label || task.status}.`,
          });
          window.dispatchEvent(new Event('taskschange'));
        },
      );
      setFeedback({ taskId: id, message: 'Saving status...' });
      await request;
    } catch (error) {
      if (active.current)
        setFeedback({
          taskId: id,
          error: true,
          message: `${error.message} Task remains in ${STAGES.find((stage) => stage.id === previous.status).label}. Drag again to retry.`,
        });
    }
  }
  function deleteTask(id) {
    if (
      prefs.confirmBeforeDelete &&
      !window.confirm('Are you sure you want to permanently delete this task?')
    ) {
      return Promise.resolve();
    }
    return mutate(
      () => api.deleteTask(projectId, id),
      () => {
        setBoard((current) => ({
          ...current,
          tasks: current.tasks.filter((task) => task.id !== id),
        }));
        setEditing(null);
        setFeedback({ taskId: null, message: 'Task deleted.' });
        window.dispatchEvent(new Event('taskschange'));
      },
    );
  }
  function saveDeliverable(group) {
    return mutate(
      () => api.saveDeliverable(projectId, group.type, group.links),
      (saved) => {
        setBoard((current) => ({
          ...current,
          anchors: current.anchors.map((anchor) => (anchor.type === saved.type ? saved : anchor)),
        }));
      },
    );
  }
  function edit(task) {
    if (lock.current) return;
    setFeedback(null);
    setEditing({ task });
  }
  if (!board)
    return (
      <section
        className="prototype-kanban"
        aria-label={`${projectName} Kanban`}
        aria-busy={!loadError}
      >
        <KanbanHeading projectName={projectName} showBreadcrumb={showBreadcrumb} />
        {loadError ? (
          <div>
            <p role="alert" className="my-3 text-sm">
              {loadError}
            </p>
            <button
              type="button"
              className="min-h-11 rounded-md border border-[var(--border-strong)] px-4 py-2"
              onClick={() => {
                setLoadError('');
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <p role="status" className="my-3 text-sm">
            Loading board...
          </p>
        )}
      </section>
    );
  const visibleTasks = filterTasks(board.tasks, filters, now);
  const hasFilters = !!(
    filters.search ||
    filters.assignee !== '*' ||
    filters.type !== 'all' ||
    filters.overdue
  );
  return (
    <section className="prototype-kanban" aria-label={`${projectName} Kanban`}>
      <a
        href="#kanban-main"
        onClick={(event) => {
          event.preventDefault();
          panelRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-[var(--bg)]"
      >
        Skip to content
      </a>
      <KanbanHeading projectName={projectName} showBreadcrumb={showBreadcrumb} />
      <KanbanViewControls
        id={viewId}
        view={view}
        onSelectView={selectView}
        onAddTask={() => createTask()}
        busy={saving}
      >
        {projects.length > 0 && onSelectProject && (
          <ProjectSwitcher projectId={projectId} projects={projects} onSelectProject={onSelectProject} />
        )}
      </KanbanViewControls>
      {prefs.showDeliverablesBanner && (
        <DeliverablesBoard anchors={board.anchors} onSave={saveDeliverable} busy={saving} />
      )}
      <TaskFilters filters={filters} members={members} onChange={setFilters} />
      <div role="status" aria-live="polite" className="sr-only">
        {saving ? 'Saving...' : ''}
      </div>
      {feedback && !visibleTasks.some((task) => task.id === feedback.taskId) && (
        <div className="mb-3 flex items-center gap-2 text-xs text-[var(--text)]">
          <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>
          <button
            type="button"
            aria-label="Dismiss task message"
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:text-[var(--accent)]"
            onClick={() => {
              setFeedback(null);
              panelRef.current?.focus();
            }}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      )}
      <div
        id="kanban-main"
        ref={panelRef}
        tabIndex={-1}
      >
        <div
          id={`${viewId}-panel-board`}
          role="tabpanel"
          aria-labelledby={`${viewId}-tab-board`}
          hidden={view !== 'board'}
          className="min-w-0 overflow-x-auto"
        >
          <KanbanBoard
            tasks={visibleTasks}
            members={members}
            now={now}
            onEdit={edit}
            onMove={moveTask}
            busy={saving}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(null)}
            onCreate={createTask}
            hasFilters={hasFilters}
            showWipLimits={prefs.showWipLimits}
            showDeadlineBadges={prefs.showDeadlineBadges}
          />
        </div>
        {VIEWS.filter(({ id }) => id !== 'board').map(({ id }) => (
          <div
            key={id}
            id={`${viewId}-panel-${id}`}
            role="tabpanel"
            aria-labelledby={`${viewId}-tab-${id}`}
            hidden={view !== id}
          />
        ))}
      </div>
      {editing && (
        <TaskModal
          task={editing.task}
          initialStatus={editing.status}
          stages={STAGES}
          team={members}
          onSave={saveTask}
          onDelete={deleteTask}
          onClose={() => {
            if (!lock.current) setEditing(null);
          }}
        />
      )}
    </section>
  );
}
