import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchRecentActivity } from '../api/dashboard'
import { api as fetchProjects } from '../api/projects'
import { activityPhrase, activityActionLabel, initialsFor, timeAgo } from '../utils/activityFeed'
import { roleLabel } from '../utils/projectRoles'
import { openTaskOnBoard } from '../utils/taskLinks'
import { openMemberProfile } from '../utils/memberLinks'
import { recordProjectVisit } from '../utils/recentProjects'

// Full "Recent activity" feed — the dashboard card (RecentActivity.jsx)
// only ever shows the latest 6 items; this page is where "All activity"
// and the sidebar's "Activity" link land for the complete history.
//
// Laid out to match TaskWorkspace.jsx (My tasks / Tasks Done / Tasks Due):
// breadcrumb ("Your work / Activity"), bold page title + subtitle, a
// bordered panel holding a type-tab toolbar (with count pills, GitLab
// status-tab style) and an Everyone/Just me scope toggle, a flat avatar-led
// list inside that panel, the same centred-circle empty state, and a
// live-status footer bar naming the endpoint this reads from.
//
// Real data now: GET /api/dashboard/activity (see activityFeed.js for the
// phrasing shared with RecentActivity.jsx's dashboard card). There's still
// no comments model, so the "Comments" tab will always show 0 until that
// ships — not a bug, just an honest reflection of what can be logged.
function buildRows(entries) {
  return entries.map((entry) => {
    const phrase = activityPhrase(entry)
    // Same identity the bolded "actor" name above already names: for a
    // joined_project entry someone *else* sees, the sentence's subject is
    // the inviter ("<inviter> added <you> to X"), not the ActivityLog
    // row's own actorEmail (the person who joined) — so the avatar has to
    // link to whichever one it's actually showing.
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
      // Only populated for task-kind entries (see dashboardRoutes.js) —
      // null for membership entries, which link to the project itself
      // instead (see openActivityTarget below).
      targetId: entry.targetId || null,
    }
  })
}

// The row's own click target, separate from the avatar's (see
// ActivityRow): a task event opens that task on the board (same
// mechanism TaskRow.jsx's dashboard rows use); a membership event has no
// task to open, so it opens the project itself. Both just land on
// '#kanban' — recordProjectVisit's project switch is what actually
// decides what's on the board once the hash change lands.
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

// Cycled per actor so avatars read as distinct people rather than one
// repeated accent-green blob (same idea as Invitations.jsx's AvatarStack).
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
        {/* A membership event's meta is empty — the project name is
            already the bolded part of the sentence above, so there's
            nothing else to add after a dangling " · ". */}
        {item.meta && <span className="text-[var(--text)]"> · {item.meta}</span>}
      </p>
    </>
  )

  return (
    <li className="relative z-10">
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-3 sm:flex-nowrap sm:px-4">
        {/* The avatar sits on top of the single continuous line the list
            draws behind it (see Activity() below) — it doesn't carry its
            own line segment, so there's no gap at the row boundary.
            Clickable only when there's an actual person to link to
            (joined_project is the one verb where the inviter, not the
            row's own actorEmail, can end up missing — see buildRows). */}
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

        {/* The row's own link to what it's about — a task event opens
            that task on the board, a membership event opens the project
            (see openActivityTarget/canOpenActivityTarget above). A plain
            <div> (not a link) when neither applies, rather than a link
            that goes nowhere. */}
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

        {/* Pinned to the row's far right, GitLab-style, rather than
            tucked next to the actor name. */}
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
  // '' = every project the signed-in user belongs to (the previous,
  // only behaviour). A specific value scopes the GET /activity call
  // itself (see fetchRecentActivity's projectId param) rather than
  // filtering client-side, so paging/limits stay meaningful per project.
  // ?projectId= off the #activity hash (Menu.jsx's project sidebar
  // "Activity" tab sends this — see its navigateProjectItem — to pre-scope
  // the feed to the project the user came from, rather than landing on
  // "All projects" every time).
  const projectIdFromHash = (hash) => {
    const [, query] = hash.slice(1).split('?')
    return new URLSearchParams(query || '').get('projectId') || ''
  }
  const [projectFilter, setProjectFilter] = useState(() => projectIdFromHash(window.location.hash || '#activity'))
  const [projectOptions, setProjectOptions] = useState([])
  const projectFilterId = useId()

  // True only when this page was reached via a project's own sidebar
  // Activity tab (the hash carries ?projectId=), not when "All projects"
  // started with no project and the user picked one from the dropdown
  // below. Locked mode hides the "Project" <select> entirely — there's
  // nothing to filter, you're just looking at this one project's feed —
  // rather than merely pre-selecting a dropdown the user could still
  // change away from it.
  const [lockedToProject, setLockedToProject] = useState(() => Boolean(projectIdFromHash(window.location.hash || '#activity')))

  // App.jsx keys pages by route name alone, so moving from one project's
  // Activity tab straight to another's (same #activity route, different
  // ?projectId=) doesn't remount this component — this hashchange listener
  // (same pattern TasksItems.jsx/TasksDue.jsx use for their own query
  // params) is what picks up the new project, not just the initial mount.
  useEffect(() => {
    const onHashChange = () => {
      const fromHash = projectIdFromHash(window.location.hash || '#activity')
      setProjectFilter(fromHash)
      setLockedToProject(Boolean(fromHash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  // Set from GET /activity's viewerRole/viewerActivityKinds (see
  // fetchRecentActivity) whenever projectFilter narrows to a single
  // project — null otherwise ("All projects" mixes roles, so there's no
  // one role to show). Lets the filter bar say *why* a role might be
  // limiting what's shown here (an observer only sees membership events,
  // never task moves) instead of a short list just looking broken.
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

  // Scope first (Everyone / Just me), same two-stage filter shape as
  // TaskWorkspace's baseFilteredTasks → tab-filtered tasks, so tab counts
  // reflect the current scope.
  const scopedItems = items.filter((item) => scope === 'everyone' || item.mine)
  const tabCounts = {
    all: scopedItems.length,
    task: scopedItems.filter((item) => item.kind === 'task').length,
    comment: scopedItems.filter((item) => item.kind === 'comment').length,
    membership: scopedItems.filter((item) => item.kind === 'membership').length,
  }
  const filtered = tab === 'all' ? scopedItems : scopedItems.filter((item) => item.kind === tab)

  // Same project name the "locked" project pill above already resolves —
  // only meaningful (and only looked up) when reached via a project's own
  // sidebar Activity tab, so the breadcrumb can show the project it's
  // actually scoped to rather than always reading as the workspace-wide page.
  const lockedProjectName = lockedToProject
    ? projectOptions.find((project) => String(project.id) === String(projectFilter))?.name || 'Project'
    : ''

  return (
    <section
      aria-labelledby="activity-heading"
      // Activity is in App.jsx's selfPaddedPages set, so <main> gives it
      // zero padding and the page has to supply its own — unlike
      // TaskWorkspace (not self-padded), which gets this same p-4 md:p-6
      // for free from <main>. Without it the breadcrumb sits flush against
      // the sticky header instead of matching Tasks Items' spacing.
      className="layout-container mx-auto w-full max-w-6xl space-y-6 p-4 text-left md:p-6"
    >
      <div className="space-y-3">
        {/* Breadcrumb trail — "Home" matches the sidebar's own label for
            #home, rather than TaskWorkspace's GitLab-style "Your work".
            Reached via a project's own sidebar tab (lockedToProject), the
            trail also carries Projects/ProjectName, same as Members.jsx/
            Prompts.jsx/TaskArchive.jsx; reached from the workspace-wide
            Activity nav item, it's just Home/Activity. */}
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
            <div role="tablist" aria-label="Filter activity by type" className="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1">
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
                    className={`-mb-px inline-flex min-h-10 items-center gap-2 border-b-2 px-3 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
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
              {/* Reached via a project's own sidebar Activity tab — this
                  feed IS that project's, so there's nothing to pick: no
                  dropdown, just a plain label naming it. Only the
                  dashboard's workspace-wide Activity page (lockedToProject
                  false) gets the "Project" filter, scoping the GET
                  /activity call itself to one project (see
                  fetchRecentActivity's projectId param) — '' keeps the
                  previous, every-project-the-user-belongs-to behaviour. */}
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

          {/* Viewer's role on the filtered project, and why that role might
              limit what's shown here — only renders once a single project
              is picked above and the server reports a role for it (see
              fetchRecentActivity's viewerRole/viewerActivityKinds). Silent
              otherwise: "All projects" mixes roles, so there's nothing
              single to report. */}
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
                {/* One continuous line behind every avatar, rather than a
                    separate segment per row — that's what keeps it unbroken
                    from the first avatar to the last instead of stopping
                    short at each row's own padding. z-10 on each row (see
                    ActivityRow) draws the avatars on top of it. */}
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