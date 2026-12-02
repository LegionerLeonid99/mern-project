// Project monthly calendar, task cards, and the undated tasks dialog.
import { useId, useState } from 'react';
import { PlusIcon } from './kanbanIcons.jsx';
import { TaskDeadlineBadge, TaskPriority, TaskTypeBadge } from './TaskCard.jsx';
import { DATE_LABEL, MONTH_LABEL } from './kanbanDates.js';
import { filledButtonClass, headerButtonClass } from './kanbanViewConstants.js';
import { assigneeDisplayName, localDate, memberEmail, stageLabel } from '../../utils/kanban.js';
import { dateParts, deadlineState } from '../../utils/deadline.js';
import KanbanDialog, { KanbanDialogClose, KanbanDialogLayout } from './KanbanDialog.jsx';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const calendarDeadlineLabel = {
  done: 'Completed',
  overdue: 'Overdue',
  today: 'Due today',
  soon: 'Due soon',
  none: 'No due date',
};

function CalendarTaskCard({ task, assignee, projectName, now, onOpen, busy }) {
  const state = deadlineState(task, now);
  const dueLabel = calendarDeadlineLabel[state];
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onOpen(task)}
      className="flex w-full flex-col items-start gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 py-1.5 text-left [overflow-wrap:anywhere] enabled:hover:bg-[var(--accent-bg)] disabled:opacity-50"
    >
      <span className="flex flex-wrap items-center gap-1">
        <TaskTypeBadge type={task.type} />
        <TaskPriority priority={task.priority} />
      </span>
      <span
        className="line-clamp-2 w-full text-xs font-semibold text-[var(--text-h)]"
        title={task.title}
      >
        {task.title}
      </span>
      {projectName ? (
        <span className="w-full text-xs text-[var(--text)]">
          <span className="font-medium text-[var(--text-h)]">{projectName}</span>
          {' · '}
          {stageLabel(task.status) ?? task.status}
        </span>
      ) : (
        <span className="w-full text-xs text-[var(--text)]">
          <span className="sr-only">Assignee: </span>
          {assigneeDisplayName({ name: assignee })}
        </span>
      )}
      {dueLabel && <TaskDeadlineBadge state={state} label={dueLabel} />}
    </button>
  );
}

function UndatedTasksDialog({ tasks, memberNames, onClose, onOpenTask, actionLabel, busy }) {
  const titleId = useId();

  return (
    <KanbanDialog titleId={titleId} onEscape={onClose}>
      <KanbanDialogLayout>
        <header className="flex items-center justify-between gap-3">
          <h2 id={titleId}>Tasks without a due date</h2>
          <KanbanDialogClose label="Close tasks without a due date" onClick={onClose} />
        </header>
        {tasks.length ? (
          <ul className="divide-y divide-[var(--border)]">
            {tasks.map((task) => {
              const details = [
                memberNames.get(task.assigneeUserId),
                task.description?.trim(),
              ].filter(Boolean);
              return (
                <li key={task.id} className="flex min-w-0 items-center justify-between gap-3 py-2">
                  <span
                    title={[task.title, ...details].join(' · ')}
                    className="min-w-0 truncate text-sm"
                  >
                    <strong className="font-bold">{task.title}</strong>
                    {details.length > 0 && (
                      <span className="font-normal text-[var(--text)]">{` · ${details.join(' · ')}`}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`${actionLabel}: ${task.title}`}
                    disabled={busy}
                    onClick={() => onOpenTask(task)}
                    className="min-h-6 shrink-0 text-sm font-bold text-[var(--text-h)] enabled:hover:underline disabled:opacity-50"
                  >
                    {actionLabel}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-[var(--text)]">
            No matching incomplete tasks without a due date.
          </p>
        )}
      </KanbanDialogLayout>
    </KanbanDialog>
  );
}

function ProjectCalendar({
  tasks,
  members = [],
  projectNames,
  now,
  onEdit,
  onOpenTask = onEdit,
  undatedActionLabel = 'Edit',
  onAddTask,
  busy,
}) {
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [showUndated, setShowUndated] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const headingId = useId();
  const monthLabel = MONTH_LABEL.format(month);
  const monthKey = localDate(month).slice(0, 7);
  const today = localDate(now);
  const tasksByDate = new Map();
  const memberNames = new Map();
  for (const member of members) {
    const email = memberEmail(member);
    if (email) memberNames.set(email, member.name);
    if (member.userId) memberNames.set(String(member.userId), member.name);
  }
  const undatedTasks = [];

  for (const task of tasks) {
    if (!dateParts(task.dueDate)) {
      if (projectNames || task.status !== 'done') undatedTasks.push(task);
    } else if (task.dueDate.startsWith(monthKey + '-')) {
      const dayTasks = tasksByDate.get(task.dueDate) ?? [];
      dayTasks.push(task);
      tasksByDate.set(task.dueDate, dayTasks);
    }
  }

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (month.getDay() + 6) % 7;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const weekCount = Math.ceil((firstWeekday + lastDay) / 7);
  // Phone view: the day whose tasks are listed under the month grid. Falls
  // back to today (when this month contains it), else the 1st.
  const defaultDateKey = today.startsWith(monthKey + '-') ? today : `${monthKey}-01`;
  const activeDateKey = selectedKey?.startsWith(monthKey + '-') ? selectedKey : defaultDateKey;
  const activeTasks = tasksByDate.get(activeDateKey) ?? [];
  function moveMonth(offset) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  const controlClass = `${headerButtonClass} ${filledButtonClass} items-center justify-center hover:opacity-90`;
  const arrowClass = `${controlClass} kanban-button-square`;

  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full md:w-auto">
          <h2 id={headingId} className="!m-0 !text-base !font-semibold !tracking-normal" aria-live="polite">
            {monthLabel}
          </h2>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setShowUndated(true)}
            className="mt-1 text-left text-xs text-[var(--text)] underline underline-offset-2 hover:text-[var(--text-h)]"
          >
            {undatedTasks.length} matching {projectNames ? 'assigned' : 'incomplete'}{' '}
            {undatedTasks.length === 1 ? 'task has' : 'tasks have'} no due date.
          </button>
        </div>
        <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-start">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={arrowClass}
              aria-label="Previous month"
              onClick={() => moveMonth(-1)}
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              className={`${controlClass} px-2.5`}
              onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}
            >
              Current month
            </button>
            <button
              type="button"
              className={arrowClass}
              aria-label="Next month"
              onClick={() => moveMonth(1)}
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <div role="region" aria-label="Monthly calendar" className="md:hidden">
        {/* Phone calendar: a compact month grid (day number + a dot per task,
            like a phone's own calendar app). Tap a day to list its tasks
            underneath. */}
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
          <div className="grid grid-cols-7 text-center" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day} className="py-1 text-[11px] font-semibold text-[var(--text)]">
                {day.slice(0, 1)}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {Array.from({ length: weekCount * 7 }, (_, cell) => {
              const day = cell - firstWeekday + 1;
              if (day < 1 || day > lastDay) return <span key={cell} aria-hidden="true" />;
              const date = new Date(year, monthIndex, day);
              const dateKey = localDate(date);
              const count = tasksByDate.get(dateKey)?.length ?? 0;
              const selected = dateKey === activeDateKey;
              const isToday = dateKey === today;
              return (
                <button
                  key={cell}
                  type="button"
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${DATE_LABEL.format(date)}, ${count} ${count === 1 ? 'task' : 'tasks'}`}
                  onClick={() => setSelectedKey(dateKey)}
                  className={`mx-auto flex h-11 w-full max-w-11 flex-col items-center justify-center gap-0.5 rounded-lg border text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-bg)] font-semibold text-[var(--text-h)]'
                      : 'border-transparent text-[var(--text-h)] hover:bg-[var(--code-bg)]'
                  }`}
                >
                  <span
                    className={`inline-flex size-6 items-center justify-center rounded-full ${
                      isToday ? 'bg-[var(--accent)] font-semibold text-[var(--bg)]' : ''
                    }`}
                  >
                    {day}
                  </span>
                  <span aria-hidden="true" className="flex h-1.5 items-center gap-0.5">
                    {Array.from({ length: Math.min(count, 3) }, (_, dot) => (
                      <span key={dot} className="size-1.5 rounded-full bg-[var(--accent)]" />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <h3 className="text-sm font-semibold text-[var(--text-h)]">
              <time dateTime={activeDateKey}>{DATE_LABEL.format(new Date(`${activeDateKey}T00:00:00`))}</time>
            </h3>
            {onAddTask && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAddTask(activeDateKey)}
                className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--code-bg)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <PlusIcon className="size-3.5" />
                Add task
              </button>
            )}
          </div>
          {activeTasks.length ? (
            <ul className="mt-3 space-y-2">
              {activeTasks.map((task) => (
                <li key={task.id}>
                  <CalendarTaskCard
                    task={task}
                    assignee={memberNames.get(task.assigneeUserId)}
                    projectName={projectNames?.get(task.projectId)}
                    now={now}
                    onOpen={onOpenTask}
                    busy={busy}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="mt-3 text-sm text-[var(--text)]">
              No tasks due this day.
            </p>
          )}
        </div>
      </div>
      <div
        role="region"
        aria-label="Monthly calendar table"
        tabIndex={0}
        className="hidden overflow-x-auto rounded-lg border border-[var(--border)] md:block"
      >
        <table
          aria-labelledby={headingId}
          className="w-full min-w-[49rem] table-fixed border-collapse text-left"
        >
          <thead className="bg-[var(--code-bg)]">
            <tr>
              {WEEKDAYS.map((day) => (
                <th
                  key={day}
                  scope="col"
                  className="border-b border-[var(--border)] p-2 text-xs font-semibold text-[var(--text-h)]"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: weekCount }, (_, week) => (
              <tr key={week} className="h-24">
                {WEEKDAYS.map((weekday, column) => {
                  const day = week * 7 + column - firstWeekday + 1;
                  const cellClass = 'border border-[var(--border)] p-2 align-top';
                  if (day < 1 || day > lastDay) return <td key={weekday} className={cellClass} />;
                  const date = new Date(year, monthIndex, day);
                  const dateKey = localDate(date);
                  const dayTasks = tasksByDate.get(dateKey);
                  return (
                    <td key={weekday} className={`relative ${cellClass}`}>
                      {onAddTask && (
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Add task due ${DATE_LABEL.format(date)}`}
                          onClick={() => onAddTask(dateKey)}
                          className="absolute inset-0 w-full enabled:hover:bg-[var(--accent-bg)]"
                        />
                      )}
                      <time
                        dateTime={dateKey}
                        aria-current={dateKey === today ? 'date' : undefined}
                        className={`pointer-events-none relative inline-flex h-6 min-w-6 items-center justify-center rounded-full text-xs tabular-nums ${dateKey === today ? filledButtonClass : 'text-[var(--text-h)]'}`}
                      >
                        <span aria-hidden="true">{day}</span>
                        <span className="sr-only">{DATE_LABEL.format(date)}</span>
                      </time>
                      {dayTasks && (
                        <ul className="mt-1 space-y-1">
                          {dayTasks.map((task) => (
                            <li key={task.id} className="relative">
                              <CalendarTaskCard
                                task={task}
                                assignee={memberNames.get(task.assigneeUserId)}
                                projectName={projectNames?.get(task.projectId)}
                                now={now}
                                onOpen={onOpenTask}
                                busy={busy}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showUndated && (
        <UndatedTasksDialog
          tasks={undatedTasks}
          memberNames={memberNames}
          onClose={() => setShowUndated(false)}
          onOpenTask={onOpenTask}
          actionLabel={undatedActionLabel}
          busy={busy}
        />
      )}
    </section>
  );
}

export default ProjectCalendar;
