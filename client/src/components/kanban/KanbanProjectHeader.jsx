// Kanban project breadcrumb, heading, role badge, project switcher, and view controls.
import { useEffect, useId, useRef, useState } from 'react';
import { openShortcutsModal } from '../../utils/shortcuts.js';
import { ChevronIcon, PlusIcon } from './kanbanIcons.jsx';
import { filledButtonClass, headerButtonClass, VIEWS } from './kanbanViewConstants.js';

export function KanbanShortcutsButton({ allowShortcuts }) {
  return (
    <button
      type="button"
      onClick={openShortcutsModal}
      aria-haspopup="dialog"
      aria-keyshortcuts={allowShortcuts ? '?' : undefined}
      title={allowShortcuts ? 'Keyboard shortcuts (?)' : 'Keyboard shortcuts'}
      className={`${headerButtonClass} hidden items-center gap-1.5 bg-[var(--bg)] px-2.5 text-[var(--text-h)] hover:bg-[var(--code-bg)] sm:inline-flex`}
    >
      <span>Shortcuts</span>
      <kbd
        aria-hidden="true"
        className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
      >
        ?
      </kbd>
    </button>
  );
}

function ViewIcon({ view }) {
  return (
    <svg
      aria-hidden="true"
      className="size-4 sm:hidden"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {view === 'board' ? (
        <>
          <rect x="3" y="4" width="5" height="16" rx="1" />
          <rect x="10" y="4" width="5" height="10" rx="1" />
          <rect x="17" y="4" width="4" height="13" rx="1" />
        </>
      ) : view === 'calendar' ? (
        <>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </>
      ) : (
        <>
          <path d="M5 21V4m0 1h11l-2 4 2 4H5" />
        </>
      )}
    </svg>
  );
}

function KanbanViewControls({
  id,
  view,
  onSelectView,
  onAddTask,
  busy,
  allowShortcuts = false,
  children,
}) {
  const tabs = useRef([]);
  const buttonClass = `${headerButtonClass} kanban-button-square sm:w-auto sm:px-2.5`;

  function navigateTabs(event, index) {
    let next;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + VIEWS.length - 1) % VIEWS.length;
        break;
      case 'ArrowRight':
        next = (index + 1) % VIEWS.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = VIEWS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    onSelectView(VIEWS[next].id);
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy || view === 'milestones'}
        onClick={onAddTask}
        aria-keyshortcuts={allowShortcuts ? 'n' : undefined}
        title={allowShortcuts ? 'Add Task (N)' : undefined}
        className={`${buttonClass} ${filledButtonClass} enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <PlusIcon className="size-4 sm:hidden" />
        <span className="sr-only sm:not-sr-only">Add Task</span>
        {allowShortcuts && (
          <kbd
            aria-hidden="true"
            className="ml-1.5 hidden rounded border border-current/40 px-1 py-0.5 font-mono text-[10px] leading-none lg:inline-block"
          >
            N
          </kbd>
        )}
      </button>
      <span aria-hidden="true" className="h-6 border-l border-[var(--border-strong)]" />
      <div role="tablist" aria-label="Project views" className="flex flex-wrap items-center gap-2">
        {VIEWS.map(({ id: key, label, shortcut }, index) => (
          <button
            key={key}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-controls={`${id}-panel-${key}`}
            aria-selected={view === key}
            aria-keyshortcuts={allowShortcuts ? shortcut.toLowerCase() : undefined}
            title={allowShortcuts ? `${label} (${shortcut})` : undefined}
            tabIndex={view === key ? 0 : -1}
            onClick={() => onSelectView(key)}
            onKeyDown={(event) => navigateTabs(event, index)}
            className={`${buttonClass} kanban-view-button ${view === key ? filledButtonClass : 'bg-[var(--bg)] hover:bg-[var(--accent-bg)]'}`}
          >
            <ViewIcon view={key} />
            <span className="sr-only sm:not-sr-only">{label}</span>
            {allowShortcuts && (
              <kbd
                aria-hidden="true"
                className="ml-1.5 hidden rounded border border-current/30 px-1 py-0.5 font-mono text-[10px] leading-none opacity-80 lg:inline-block"
              >
                {shortcut}
              </kbd>
            )}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

const ROLE_BADGE_TYPES = {
  owner: 'owner',
  'project manager': 'manager',
  developer: 'developer',
  'senior developer': 'developer',
  'junior developer': 'junior-developer',
  designer: 'designer',
  'ui designer': 'designer',
  tester: 'tester',
  observer: 'member',
  member: 'member',
};

function ProjectRoleBadge({ role }) {
  const roleKey = String(role || 'Member')
    .trim()
    .toLowerCase();
  const badgeType = ROLE_BADGE_TYPES[roleKey] || 'member';
  const label =
    roleKey === 'ui designer'
      ? 'UI Designer'
      : roleKey.replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <span
      className={`kanban-role-badge kanban-role-${badgeType} inline-flex items-center rounded-md border px-1 font-mono text-xs/[14px]`}
    >
      {label}
    </span>
  );
}

export function KanbanHeading({
  projectName,
  showBreadcrumb,
  // 'calendar' when reached via the project sidebar's Calendar tab
  // (#kanban?view=calendar — see Menu.jsx's projectNavItems), otherwise
  // the board itself. Adds a trailing "Calendar" crumb and swaps the
  // heading to match, the same way every other project-scoped page's
  // heading matches its own breadcrumb's last crumb (Members, Prompt
  // Library, Archived Tasks). The plain board view intentionally has no
  // 4th crumb — the project IS the board, nothing more specific to name.
  view = 'board',
  currentUserRole,
  githubRepo = null,
  mobileProjectSwitcher,
}) {
  const onCalendar = view === 'calendar';
  return (
    <header className="mb-6 space-y-3">
      {(showBreadcrumb || currentUserRole || githubRepo?.fullName) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {showBreadcrumb && (
            <nav aria-label="Kanban breadcrumb">
              <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
                <li>
                  <a
                    href="#home"
                    className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Home
                  </a>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <a
                    href="#projects"
                    className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Projects
                  </a>
                </li>
                <li aria-hidden="true">/</li>
                {onCalendar ? (
                  <>
                    <li>
                      <a
                        href="#kanban"
                        className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                      >
                        {projectName || 'Project'}
                      </a>
                    </li>
                    <li aria-hidden="true">/</li>
                    <li>
                      <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                        Calendar
                      </span>
                    </li>
                  </>
                ) : (
                  <li>
                    <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                      {projectName || 'Project'}
                    </span>
                  </li>
                )}
              </ol>
            </nav>
          )}
          {githubRepo?.fullName && (
            <a
              href={githubRepo.htmlUrl || `https://github.com/${githubRepo.fullName}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-6 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              GitHub · {githubRepo.fullName}
            </a>
          )}
          {currentUserRole && (
            <div className="ml-auto flex items-center gap-2 text-xs text-[var(--text)]">
              Your project role:
              <ProjectRoleBadge role={currentUserRole} />
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="!m-0 [overflow-wrap:anywhere] !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]">
            {onCalendar ? 'Calendar' : projectName || 'Project'}
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">
            {onCalendar
              ? "This project's scheduled tasks and upcoming deadlines."
              : 'Organise project tasks, track deadlines, and see work move through each stage.'}
          </p>
        </div>
        {mobileProjectSwitcher}
      </div>
    </header>
  );
}

function ProjectSwitcher({
  projectId,
  projects,
  onSelectProject,
  onOpenGithubImport,
  compact = false,
  triggerRef,
  allowShortcuts = false,
}) {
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
      className="relative"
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
        ref={(node) => {
          buttonRef.current = node;
          if (triggerRef) triggerRef.current = node;
        }}
        type="button"
        aria-expanded={open}
        aria-controls={optionsId}
        aria-keyshortcuts={allowShortcuts ? 's' : undefined}
        onClick={() => setOpen((value) => !value)}
        aria-label={compact ? 'Switch project' : undefined}
        title={compact ? 'Switch project' : allowShortcuts ? 'Switch Projects (S)' : undefined}
        className={
          compact
            ? 'kanban-button kanban-button-square rounded-full text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
            : `${headerButtonClass} ${filledButtonClass} items-stretch overflow-hidden shadow-2xs transition-opacity hover:opacity-90`
        }
      >
        {compact ? (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" />
          </svg>
        ) : (
          <>
            <span className="flex items-center px-2.5">Switch Projects</span>
            <span className="flex w-[calc(var(--kanban-control-size)-2px)] shrink-0 items-center justify-center border-l border-[var(--border-strong)]">
              <ChevronIcon size={14} />
            </span>
          </>
        )}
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
        {onOpenGithubImport && (
          <li className="mt-1 border-t border-[var(--border)] pt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenGithubImport();
              }}
              className="flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--social-bg)]"
            >
              + Import GitHub Issues…
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

// Project identity and members belong to the parent project page.

export { KanbanViewControls, ProjectSwitcher };