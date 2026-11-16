import { useEffect, useState } from 'react';
import KanbanBoard from '../components/kanban/KanbanBoard.jsx';
import TaskModel from '../components/kanban/TaskModel.jsx';
import TaskFilters from '../components/kanban/TaskFilters.jsx';
import DeliverablesBoard from '../components/kanban/DeliverablesBoard.jsx';
import { EMPTY_FILTERS, STAGES, emptyLinks, saveTaskRecord } from '../utils/kanban.js';
import { filterTasks } from '../utils/taskFilters.js';

// Project identity and members belong to the parent project page.
export default function KanbanPage({ projectId, projectName = 'Project', members = [], initialTasks = [], initialAnchors }) {
  if (!projectId) return <p>Select a project to view its Kanban board.</p>;
  return <ProjectKanban key={projectId} {...{ projectId, projectName, members, initialTasks, initialAnchors }}/>;
}
function ProjectKanban({ projectId, projectName, members, initialTasks, initialAnchors }) {
  const storageKey = `group10.kanban.prototype.v1:${projectId}`;
  const [loaded] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const board = raw === null ? { tasks: initialTasks, anchors: initialAnchors ?? emptyLinks(projectId) } : JSON.parse(raw);
      if (!Array.isArray(board.tasks) || !Array.isArray(board.anchors)) throw new Error('Invalid saved board');
      return { board };
    } catch { return { error: 'Saved board could not be loaded. Your saved data has not been replaced.' }; }
  });
  const [board, setBoard] = useState(loaded.board);
  const [storageError, setStorageError] = useState('');
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [editing, setEditing] = useState(null);
  const [view, setView] = useState('board');
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  function updateBoard(next) {
    setBoard(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setStorageError(''); }
    catch { setStorageError('Changes could not be saved. Keep this page open and allow browser storage before reloading.'); }
  }
  function saveTask(fields) {
    const task = saveTaskRecord(fields, editing.task, projectId, crypto.randomUUID());
    updateBoard({ ...board, tasks: editing.task ? board.tasks.map((item) => item.id === task.id ? task : item) : [...board.tasks, task] });
    setFeedback(editing.task ? 'Task saved.' : 'Task created.'); setEditing(null);
  }
  function deleteTask(id) { updateBoard({ ...board, tasks: board.tasks.filter((task) => task.id !== id) }); setEditing(null); setFeedback('Task deleted.'); }
  function edit(task) { setFeedback(''); setEditing({ task }); }
  if (!board) return <section className="prototype-kanban"><p role="alert">{loaded.error}</p></section>;
  const visibleTasks = filterTasks(board.tasks, filters, now);
  const hasFilters = !!(filters.search || filters.assignee !== '*' || filters.type !== 'all' || filters.overdue);
  return <section className="prototype-kanban" aria-label={`${projectName} Kanban`}>
    <a href="#kanban-main" className="sr-only focus:not-sr-only">Skip to content</a>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl font-semibold">Project Tracker</h1><span className="text-sm text-text-muted">{projectName}</span></header>
    {storageError && <p role="alert" className="mb-4 rounded-lg border border-due-neutral bg-surface-card p-4 text-sm">{storageError}</p>}
    <div role="group" aria-label="Project views" className="mb-4 flex flex-wrap items-center gap-2">
      <button type="button" aria-label="Add task" title="Add task" disabled={view !== 'board'} onClick={() => edit(null)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-brand-primary text-white disabled:opacity-40"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
      <span aria-hidden="true" className="mx-2 text-due-neutral">|</span>
      {['board', 'deliverables'].map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={`min-h-11 rounded-md border px-4 py-2 text-sm font-medium capitalize ${view === option ? 'border-brand-primary bg-brand-primary text-white' : 'border-due-neutral bg-surface-card'}`}>{option}</button>)}
    </div>
    {view === 'board' && <TaskFilters filters={filters} members={members} onChange={setFilters}/>}
    <p role="status" aria-live="polite" className="mb-4 text-sm text-text-muted">{feedback}</p>
    <main id="kanban-main" tabIndex={-1} aria-label={view === 'board' ? 'Task board' : 'Deliverables'} className="min-w-0 overflow-x-auto">
      {view === 'board' ? <KanbanBoard tasks={visibleTasks} members={members} now={now} onEdit={edit} hasFilters={hasFilters}/> : <DeliverablesBoard anchors={board.anchors} onSave={(updated) => updateBoard({ ...board, anchors: board.anchors.map((anchor) => anchor.id === updated.id ? updated : anchor) })}/>}
    </main>
    {editing && <TaskModel task={editing.task} stages={STAGES} team={members} onSave={saveTask} onDelete={deleteTask} onClose={() => setEditing(null)}/>}
  </section>;
}
