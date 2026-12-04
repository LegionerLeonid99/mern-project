import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchRecentActivity } from '../api/dashboard'
import { api as fetchProjects } from '../api/projects'
import { activityPhrase, activityActionLabel, initialsFor, timeAgo } from '../utils/activityFeed'
import { roleLabel } from '../utils/projectRoles'
import { openTaskOnBoard } from '../utils/taskLinks'
import { openMemberProfile } from '../utils/memberLinks'
import { recordProjectVisit } from '../utils/recentProjects'

// The full activity feed: the dashboard card (RecentActivity.jsx) shows only the latest few,
// and "All activity" and the sidebar's Activity link land here.
// Laid out like TaskWorkspace: breadcrumb, title, a panel with type tabs (count pills) and an
// Everyone / Just me toggle, an avatar list, an empty state, and a status footer.
// Reads GET /api/dashboard/activity (phrasing shared via activityFeed.js). There is no comments
// model yet, so the Comments tab always shows 0.
function buildRows(entries) {
  return entries.map((entry) => {
    const phrase = activityPhrase(entry)
    // For someone else's joined_project the sentence's subject is the inviter, not the person
    // who joined, so the avatar must link to whichever one is shown.
    const actorEmail = entry.verb === 'joined_project' && !entry.mine ? entry.inviterEmail : entry.actorEmail
    return {
      id: entry.id,
      actor: phrase.actor,
      actorEmail,
      initials: initialsFor(phrase.actor === 'You' ? entry.actorName : phrase.actor),
      action: activityActionLabel(entry),
      bold: phrase.bold,
      suffix: phrase.suffix,
      meta: entry.targetType === 'project' ? '' : entry.projectName,
      timestamp: timeAgo(entry.createdAt),
      kind: entry.kind,
      mine: entry.mine,
      projectId: entry.projectId,
      projectName: entry.projectName,
      // Task entries only; null for membership entries, which open the project.
      targetId: entry.targetId || null,
    }
  })
}

// A row's click target, separate from the avatar's: a task event opens that task on the board,
// a membership event opens the project. Both land on '#kanban'; recordProjectVisit decides
// which project the board shows.
function openActivityTarget(item) {
  if (item.kind === 'task' && item.targetId) {
    openTaskOnBoard({ id: item.targetId, projectId: item.projectId, projectName: item.projectName })
    return true
  }
  if (item.kind === 'membership' && item.projectId) {
    recordProjectVisit(item.projectId, item.projectName, { logView: false })
    window.location.hash = '#kanban'
    return true
  }
  return false
}

function canOpenActivityTarget(item) {
  return (item.kind === 'task' && Boolean(item.targetId)) || (item.kind === 'membership' && Boolean(item.projectId))
}

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'task', label: 'Task events' },
  { key: 'comment', label: 'Comments' },
  { key: 'membership', label: 'Membership' },
]

const SCOPE_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'me', label: 'Just me' },
]

// Cycled per actor so avatars look like different people.
const AVATAR_PALETTE = ['#0F766E', '#7C3AED', '#2563EB', '#D97706', '#DB2777']
function avatarColor(name) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length]
}

function ActivityRow({ item }) {
  const avatarLabel = `View ${item.actor === 'You' ? 'your' : `${item.actor}'s`} profile`
  const body = (
    <>
      <p className="m-0 text-[13.5px] font-semibold text-[var(--text-h)]">{item.actor}</p>
      <p className="mt-0.5 text-[13px] text-[var(--text)]">{item.action}</p>
      <p className="mt-1 text-[13.5px] leading-5 text-[var(--text-h)]">
        <span className="font-semibold text-[var(--accent)]">{item.bold}</span>
        {item.suffix}
        {/* A membership event has no meta: the project is already in the sentence. */}
        {item.meta && <span className="text-[var(--text)]"> · {item.meta}</span>}
      </p>
    </>
  )

  return (
    <li className="relative z-10">
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-3 sm:flex-nowrap sm:px-4">
        {/* The avatar sits on the list's continuous line. A button only when there is a person to link to. */}
        {item.actorEmail ? (
          <button
            type="button"
            onClick={() => openMemberProfile({ memberId: item.actorEmail, projectId: item.projectId, projectName: item.projectName })}
            aria-label={avatarLabel}
            title={avatarLabel}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-semibold text-white transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            style={{ background: avatarColor(item.actor) }}
          >
            {item.initials}
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-semibold text-white"
            style={{ background: avatarColor(item.actor) }}
          >
            {item.initials}
          </span>
        )}

        {/* Opens the task (task events) or the project (membership events); a plain div when neither applies. */}
        {canOpenActivityTarget(item) ? (
          <a
            href="#kanban"
            onClick={(event) => {
              event.preventDefault()
              openActivityTarget(item)
            }}
            className="-my-1 min-w-0 flex-1 rounded-sm py-1 pb-2 hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            {body}
          </a>
        ) : (
          <div className="min-w-0 flex-1 pb-2">{body}</div>
        )}

        {/* Pinned to the row's far right. */}
        <span className="ml-11 shrink-0 text-xs whitespace-nowrap text-[var(--text)] sm:ml-auto sm:pl-3">{item.timestamp}</span>
      </div>
    </li>
  )
}

function Activity() {
  const [tab, setTab] = useState('all')
  const tabListId = useId()
  const tabRefs = useRef([])
  const [scope, setScope] = useState('everyone')
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [items, setItems] = useState([])
  // '' = all of the user's projects; otherwise the GET /activity call is scoped to one project.
  // The initial value comes from ?projectId= on the #activity hash (sent by the project sidebar tab).
  const projectIdFromHash = (hash) => {
    const [, query] = hash.slice(1).split('?')
    return new URLSearchParams(query || '').get('projectId') || ''
  }
  const [projectFilter, setProjectFilter] = useState(() => projectIdFromHash(window.location.hash || '#activity'))
  const [projectOptions, setProjectOptions] = useState([])
  const projectFilterId = useId()

  // True only when opened from a project's sidebar tab (the hash carries ?projectId=); it hides
  // the project <select>, since there is nothing to filter.
  const [lockedToProject, setLockedToProject] = useState(() => Boolean(projectIdFromHash(window.location.hash || '#activity')))

  // App.jsx keys pages by route name, so moving between two projects' Activity tabs does not
  // remount this page; this listener picks up the new ?projectId=.
  useEffect(() => {
    const onHashChange = () => {
      const fromHash = projectIdFromHash(window.location.hash || '#activity')
      setProjectFilter(fromHash)
      setLockedToProject(Boolean(fromHash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  // From GET /activity when one project is chosen (null for All projects, where roles differ).
  // Lets the bar explain why a role such as observer sees fewer events.
  const [viewerRole, setViewerRole] = useState(null)
  const [viewerActivityKinds, setViewerActivityKinds] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setProjectOptions(data)
      })
      .catch(() => {
        /* Project list is just for the filter dropdown — leave it empty on failure. */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const load = useCallback(() => {
    fetchRecentActivity(100, projectFilter)
      .then((data) => {
        setItems(buildRows(data))
        setViewerRole(data.viewerRole ?? null)
        setViewerActivityKinds(data.viewerActivityKinds ?? null)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [projectFilter])

  useEffect(() => {
    load()
    window.addEventListener('taskschange', load)
    window.addEventListener('projectschange', load)
    return () => {
      window.removeEventListener('taskschange', load)
      window.removeEventListener('projectschange', load)
    }
  }, [load])

  // Scope first, then tab, so the tab counts reflect the current scope.
  const scopedItems = items.filter((item) => scope === 'everyone' || item.mine)
  const tabCounts = {
    all: scopedItems.length,
    task: scopedItems.filter((item) => item.kind === 'task').length,
    comment: scopedItems.filter((item) => item.kind === 'comment').length,
    membership: scopedItems.filter((item) => item.kind === 'membership').length,
  }
  const filtered = tab === 'all' ? scopedItems : scopedItems.filter((item) => item.kind === tab)

  // Project name for the breadcrumb; only looked up when opened from a project's sidebar tab.
  const lockedProjectName = lockedToProject
    ? projectOptions.find((project) => String(project.id) === String(projectFilter))?.name || 'Project'
    : ''

  return (
    <section
      aria-labelledby="activity-heading"
      // Self-padded page (App.jsx selfPaddedPages): <main> adds no padding, so this page supplies its own.
      className="layout-container mx-auto w-full max-w-6xl space-y-6 p-4 text-left md:p-6"
    >
      <div className="space-y-3">
        {/* "Home" matches the sidebar label. From a project's sidebar tab the trail also carries Projects / <ProjectName>. */}
        <nav aria-label="Activity breadcrumb">
          <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
            <li>
              <a
                href="#home"
                className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Home
              </a>
            </li>
            <li aria-hidden="true" className="text-[var(--text)]">
              /
            </li>
            {lockedToProject && (
              <>
                <li>
                  <a
                    href="#projects"
                    className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Projects
                  </a>
                </li>
                <li aria-hidden="true" className="text-[var(--text)]">
                  /
                </li>
                <li>
                  <a
                    href="#kanban"
                    className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    {lockedProjectName}
                  </a>
                </li>
                <li aria-hidden="true" className="text-[var(--text)]">
                  /
                </li>
              </>
            )}
            <li>
              <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                Activity
              </span>
            </li>
          </ol>
        </nav>

        {/* Page title */}
        <div>
          <h1
            id="activity-heading"
            className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]"
          >
            Activity
          </h1>
          <p className="mt-1 text-xs text-[var(--text)]">Everything that's happened across your projects.</p>
        </div>

        {/* Toolbar + List/Empty Container */}
        <div className="overflow-visible rounded-md border border-[var(--border)] bg-[var(--bg)]">
          {/* Type tabs + Everyone/Just me scope toggle */}
          <div className="flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--code-bg)] p-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div role="tablist" aria-label="Filter activity by type" className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto">
              {TABS.map((item, index) => {
                const selected = tab === item.key
                return (
                  <button
                    key={item.key}
                    ref={(el) => {
                      tabRefs.current[index] = el
                    }}
                    id={`${tabListId}-tab-${item.key}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabListId}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setTab(item.key)}
                    onKeyDown={(event) => {
                      let nextIndex = -1
                      if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length
                      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length
                      else if (event.key === 'Home') nextIndex = 0
                      else if (event.key === 'End') nextIndex = TABS.length - 1
                      if (nextIndex !== -1) {
                        event.preventDefault()
                        setTab(TABS[nextIndex].key)
                        tabRefs.current[nextIndex]?.focus()
                      }
                    }}
                    className={`-mb-px inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
                      selected
                        ? 'border-[var(--text-h)] font-semibold text-[var(--text-h)]'
                        : 'border-transparent font-medium text-[var(--text)] hover:text-[var(--text-h)]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--social-bg)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-h)]">
                      {tabCounts[item.key]}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 lg:shrink-0">
              {/* Opened from a project's sidebar tab: the feed is that project's, so show its name instead of the dropdown. */}
              {lockedToProject ? (
                <span className="min-h-9 rounded-sm border border-[var(--border)] bg-[var(--social-bg)] px-2 py-1.5 text-xs font-medium text-[var(--text-h)]">
                  {projectOptions.find((project) => String(project.id) === String(projectFilter))?.name || 'This project'}
                </span>
              ) : (
                <>
                  <label htmlFor={projectFilterId} className="sr-only">
                    Filter activity by project
                  </label>
                  <select
                    id={projectFilterId}
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                    className="min-h-9 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs font-medium text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    <option value="">All projects</option>
                    {projectOptions.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <div
                role="group"
                aria-label="Filter activity by who"
                className="flex shrink-0 items-stretch overflow-hidden rounded-sm border border-[var(--border-strong)] bg-[var(--bg)]"
              >
                {SCOPE_OPTIONS.map((opt) => {
                  const selected = scope === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setScope(opt.value)}
                      className={`min-h-9 px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        selected
                          ? 'bg-[var(--accent-bg)] text-[var(--accent)]'
                          : 'text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* The viewer's role on the chosen project, and why it may limit what is shown. Only when one project is picked and the server reports a role. */}
          {projectFilter && viewerRole && (
            <p className="m-0 border-b border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-2 text-xs text-[var(--text)]">
              Viewing as <span className="font-semibold text-[var(--text-h)]">{roleLabel(viewerRole)}</span> on this project.
              {viewerActivityKinds && !viewerActivityKinds.includes('task') && (
                <> This role only sees membership events here — task activity (moves, updates) is hidden from it.</>
              )}
            </p>
          )}

          {/* Activity Panel (List, Empty State, Loading, or Error) */}
          <div
            role="tabpanel"
            id={`${tabListId}-panel`}
            aria-labelledby={`${tabListId}-tab-${tab}`}
          >
            {status === 'error' ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <p role="alert" className="!m-0 text-sm text-[var(--text)]">
                  Couldn't load activity.{' '}
                  <button
                    type="button"
                    onClick={load}
                    className="font-semibold text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Try again
                  </button>
                </p>
              </div>
            ) : status === 'loading' ? (
              <p role="status" className="px-6 py-16 text-center text-sm text-[var(--text)]">
                Loading activity…
              </p>
            ) : filtered.length > 0 ? (
              <ul className="relative m-0 list-none p-0">
                {/* One continuous line behind every avatar; each row's z-10 draws the avatar on top of it. */}
                <span aria-hidden="true" className="absolute top-7 bottom-7 left-8 z-0 w-0.5 bg-[var(--accent-border)]" />
                {filtered.map((item) => (
                  <ActivityRow key={item.id} item={item} />
                ))}
              </ul>
            ) : (
              /* Same centred circular empty state as TaskWorkspace */
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <div
                  aria-hidden="true"
                  className="flex h-24 w-24 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--social-bg)] text-[var(--text)]"
                >
                  <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </div>
                <h2 className="!m-0 !mt-5 !text-lg !font-semibold text-[var(--text-h)]">
                  {items.length === 0
                    ? 'No activity yet'
                    : tab === 'all'
                      ? 'Nothing to show'
                      : 'No activity matches this filter'}
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text)]">
                  {items.length === 0
                    ? "Task moves and project invites will show up here once there's something to log."
                    : 'Switch tabs or scope to see other activity.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Status & Matching API Route Indicator — same pattern as TaskWorkspace */}
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--border)] bg-[var(--code-bg)] px-3.5 py-2 text-xs text-[var(--text)]"
      >
        <span className="inline-flex items-center gap-2 text-[var(--text-h)]">
          <span aria-hidden="true" className="text-[var(--accent)]">✓</span>
          Showing {filtered.length} activity {filtered.length === 1 ? 'item' : 'items'}.
        </span>
        <span className="tabular-nums">
          Endpoint: <code>GET /api/dashboard/activity</code>
        </span>
      </div>
    </section>
  )
}

export default Activity