import TaskCard from './TaskCard.jsx';
import { STAGES } from '../../utils/kanban.js';
export default function KanbanBoard({ tasks, members, now, onEdit, hasFilters }) {
  return (<div className="grid w-full min-w-[960px] grid-cols-4 gap-6">{STAGES.map((stage) => {
    const columnTasks = tasks.filter((task) => task.status === stage.id);
    return <section key={stage.id} aria-labelledby={`stage-${stage.id}`} className="min-w-0">
      <header className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3"><h3 id={`stage-${stage.id}`} className="text-base font-semibold uppercase">{stage.label}</h3><span className="font-mono text-xs text-[var(--text)]" aria-label={`${columnTasks.length} tasks`}>{columnTasks.length}</span></header>
      {!columnTasks.length ? <p className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text)]">{hasFilters ? 'No matching tasks.' : 'No tasks yet.'}</p> : <ul className="space-y-4">{columnTasks.map((task) => <li key={task.id}><TaskCard task={task} members={members} now={now} onEdit={onEdit}/></li>)}</ul>}
    </section>;
  })}</div>);
}
