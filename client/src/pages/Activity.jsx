import { useState } from 'react'

// Full "Recent activity" feed — the dashboard card (RecentActivity.jsx)
// only ever shows the latest 6 items; this page is where "All activity"
// and the sidebar's "Activity" link land for the complete history.
//
// Laid out to match TaskWorkspace.jsx (My tasks / Tasks Done / Tasks Due):
// breadcrumb ("Your work / Activity"), bold page title + subtitle, a
// bordered panel holding a type-tab toolbar (with count pills, GitLab
// status-tab style) and an Everyone/Just me scope toggle, a flat avatar-led
// list inside that panel, the same centred-circle empty state, and a
// live-status footer bar naming the endpoint this will read from.
//
// There's no backend activity-log route yet (see AGENTS.md), so this
// starts empty rather than showing invented events for people/projects
// this account may not even be able to see. The empty state below
// ("No activity yet") already handles a zero-length feed; once a real
// GET /api/activity (or similar) exists, fetch into this state instead
// of hand-writing entries here.
const ACTIVITY_FEED = []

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
  return (
    <li className="relative z-10">
      <div className="flex gap-3 px-4 py-3">
        {/* The avatar sits on top of the single continuous line the list
            draws behind it (see Activity() below) — it doesn't carry its
            own line segment, so there's no gap at the row boundary. */}
        <span
          aria-hidden="true"
          className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-semibold text-white"
          style={{ background: avatarColor(item.actor) }}
        >
          {item.initials}
        </span>

        <div className="min-w-0 flex-1 pb-2">
          <p className="m-0 text-[13.5px] font-semibold text-[var(--text-h)]">{item.actor}</p>
          <p className="mt-0.5 text-[13px] text-[var(--text)]">{item.action}</p>
          <p className="mt-1 text-[13.5px] leading-5 text-[var(--text-h)]">
            <span className="font-semibold text-[var(--accent)]">{item.bold}</span>
            {item.suffix}
            <span className="text-[var(--text)]"> · {item.meta}</span>
          </p>
        </div>

        {/* Pinned to the row's far right, GitLab-style, rather than
            tucked next to the actor name. */}
        <span className="ml-auto shrink-0 pl-3 text-xs whitespace-nowrap text-[var(--text)]">{item.timestamp}</span>
      </div>
    </li>
  )
}

function Activity() {
  const [tab, setTab] = useState('all')
  const [scope, setScope] = useState('everyone')

  // Scope first (Everyone / Just me), same two-stage filter shape as
  // TaskWorkspace's baseFilteredTasks → tab-filtered tasks, so tab counts
  // reflect the current scope.
  const scopedItems = ACTIVITY_FEED.filter((item) => scope === 'everyone' || item.mine)
  const tabCounts = {
    all: scopedItems.length,
    task: scopedItems.filter((item) => item.kind === 'task').length,
    comment: scopedItems.filter((item) => item.kind === 'comment').length,
    membership: scopedItems.filter((item) => item.kind === 'membership').length,
  }
  const filtered = tab === 'all' ? scopedItems : scopedItems.filter((item) => item.kind === tab)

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
            #home, rather than TaskWorkspace's GitLab-style "Your work". */}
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
            <div role="tablist" aria-label="Filter activity by type" className="flex items-center gap-1">
              {TABS.map((item) => {
                const selected = tab === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(item.key)}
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

            <div
              role="tablist"
              aria-label="Filter activity by who"
              className="flex shrink-0 items-stretch overflow-hidden rounded-sm border border-[var(--border-strong)] bg-[var(--bg)]"
            >
              {SCOPE_OPTIONS.map((opt) => {
                const selected = scope === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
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

          {/* Activity Panel (List or Empty State) */}
          <div role="tabpanel" aria-label={`${TABS.find((t) => t.key === tab)?.label} activity`}>
            {filtered.length > 0 ? (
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
                  {ACTIVITY_FEED.length === 0
                    ? 'No activity yet'
                    : tab === 'all'
                      ? 'Nothing to show'
                      : 'No activity matches this filter'}
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text)]">
                  {ACTIVITY_FEED.length === 0
                    ? "Task moves, comments, and project invites will show up here once there's something to log."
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
          Endpoint: <code>GET /api/activity (not built yet)</code>
        </span>
      </div>
    </section>
  )
}

export default Activity