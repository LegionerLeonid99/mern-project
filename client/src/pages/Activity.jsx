/**
 * client/src/pages/Activity.jsx
 * Purpose: Render the Activity page showing a complete chronological feed of project events
 * (task moves, comments, membership changes) with tabs to filter by event type and a scope
 * toggle (Everyone / Just me). Mirrors GitLab's Activity page layout.
 * Fits in: Hash route `#activity` (reached from Dashboard sidebar "Activity" link).
 * Renders breadcrumb, header, tab list (All / Task events / Comments / Membership),
 * scope toggle (Everyone / Just me), and a flat avatar-led list with a continuous timeline
 * line. Data is hardcoded in ACTIVITY_FEED — no backend activity-log endpoint exists yet.
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-20 (origin branch UserDashboardSprint2-Laurat, commit "Add an Activity page and surface it alongside Invitations in the sidebar")
 * Contributors: Laurat Koki (2 commits)
 *   - 2026-11-20 Laurat Koki: Add an Activity page and surface it alongside Invitations in the sidebar
 *   - 2026-11-20 Laurat Koki: Layout fixed
 */

import { useState } from 'react'

// Full "Recent activity" feed — the dashboard card (RecentActivity.jsx)
// only ever shows the latest 6 items; this page is where "All activity"
// and the sidebar's "Activity" link land for the complete history.
//
// Laid out after GitLab's own Activity page (breadcrumb, a row of
// event-type tabs, then a flat avatar-led list with the timestamp at the
// top-right of each row) rather than the dashboard card's dotted
// timeline — same event wording as the card, reworded for Kanban events
// instead of Git semantics, with `kind` added so it can be filtered the
// way GitLab filters Push/Merge/Issue events. `mine` flags Amira's own
// events for the Everyone/Just me toggle. Hardcoded for now — there's no
// backend activity-log route yet (see AGENTS.md).
const ACTIVITY_FEED = [
  { id: 1, kind: 'task', actor: 'Amira', initials: 'AM', action: 'Moved a task', bold: '"Fix login validation bug"', suffix: ' to Review', meta: 'Project Alpha', timestamp: '2h ago', mine: true },
  { id: 2, kind: 'membership', actor: 'Jordan', initials: 'JO', action: 'Added you to a project', bold: 'Marketing Site Revamp', suffix: ' as Project Manager', meta: 'Marketing Site Revamp', timestamp: '5h ago', mine: false },
  { id: 3, kind: 'comment', actor: 'Priya', initials: 'PR', action: 'Commented on a task', bold: '"Fix chart labels overlapping on phones"', meta: 'Project Alpha', timestamp: 'yesterday', mine: false },
  { id: 4, kind: 'task', actor: 'Chidi', initials: 'CH', action: 'Created a task', bold: '"Write unit tests"', meta: 'Portfolio Site', timestamp: 'yesterday', mine: false },
  { id: 5, kind: 'task', actor: 'Darwin', initials: 'DA', action: 'Marked a task', bold: '"Set up MongoDB connection"', suffix: ' Done', meta: 'CM6311 Group Project', timestamp: '2 days ago', mine: false },
  { id: 6, kind: 'task', actor: 'Amira', initials: 'AM', action: 'Updated a task description', bold: '"Review mobile navigation"', meta: 'Marketing Site Revamp', timestamp: '3 days ago', mine: true },
  { id: 7, kind: 'task', actor: 'Amira', initials: 'AM', action: 'Created a task', bold: '"Set up design tokens"', meta: 'CM6311 Group Project', timestamp: '4 days ago', mine: true },
  { id: 8, kind: 'membership', actor: 'Amira', initials: 'AM', action: 'Accepted an invitation', bold: 'Design Systems Guild', meta: 'Design Systems Guild', timestamp: '5 days ago', mine: true },
  { id: 9, kind: 'comment', actor: 'Amira', initials: 'AM', action: 'Commented on a task', bold: '"Build the onboarding checklist"', meta: 'CM6311 Group Project', timestamp: '6 days ago', mine: true },
  { id: 10, kind: 'task', actor: 'Amira', initials: 'AM', action: 'Marked a task', bold: '"Write API documentation"', suffix: ' In Progress', meta: 'Portfolio Site', timestamp: '1 week ago', mine: true },
  { id: 11, kind: 'comment', actor: 'Grace', initials: 'GR', action: 'Replied to your comment', bold: '"Invite flow"', meta: 'Design Systems Guild', timestamp: '1 week ago', mine: false },
]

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

/**
 * ActivityRow — renders a single activity feed row with avatar, actor name,
 * action text, bolded target (task/comment/project), metadata, and timestamp.
 * The avatar sits on top of a continuous vertical line drawn by the parent
 * Activity component (see the <span className="absolute ..."> in Activity).
 * Props:
 *   - item: object — single entry from ACTIVITY_FEED with keys:
 *       actor, initials, action, bold, suffix, meta, timestamp, kind, mine
 * Accessibility: avatar is aria-hidden (decorative); timestamp is plain text
 * at row end (GitLab-style).
 */
function ActivityRow({ item }) {
  return (
    <li className="relative z-10">
      <div className="flex gap-3 py-3">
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

/**
 * Activity — main page component for the Activity route (#activity).
 * State:
 *   - tab: 'all' | 'task' | 'comment' | 'membership' — event-type filter
 *   - scope: 'everyone' | 'me' — whose events to show (all users or just current user)
 * Derived:
 *   - filtered: ACTIVITY_FEED filtered by tab (kind) and scope (mine flag)
 * Renders: breadcrumb nav (Amira / CM6311 Group 10 / Activity), H1, tab list for
 * event-type filter, pill toggle for scope filter, and the activity list
 * (ul with continuous timeline line + ActivityRow items) or empty state.
 * Layout mirrors GitLab's Activity page: breadcrumb → header → filter tabs → list.
 */
function Activity() {
  const [tab, setTab] = useState('all')
  const [scope, setScope] = useState('everyone')

  const filtered = ACTIVITY_FEED
    .filter((item) => tab === 'all' || item.kind === tab)
    .filter((item) => scope === 'everyone' || item.mine)

  return (
    <div className="w-full py-8" style={{ padding: '32px clamp(20px, 4vw, 56px) 40px' }}>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-[var(--text)]">
        <a href="#home" className="hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          Amira
        </a>
        <span aria-hidden="true">/</span>
        <a href="#home" className="hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          CM6311 Group 10
        </a>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="font-medium text-[var(--text-h)]">Activity</span>
      </nav>

      <h1 className="mt-2 text-[26px] font-semibold leading-8 tracking-tight text-[var(--text-h)]">Activity</h1>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]">
        <div role="tablist" aria-label="Filter activity by type" className="flex gap-6">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={`-mb-px border-b-2 pb-2.5 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                tab === item.key
                  ? 'border-[var(--accent)] text-[var(--text-h)]'
                  : 'border-transparent text-[var(--text)] hover:text-[var(--text-h)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div role="tablist" aria-label="Filter activity by who" className="mb-2 flex shrink-0 gap-1 rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-1">
          {SCOPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={scope === opt.value}
              onClick={() => setScope(opt.value)}
              className={`rounded px-3 py-1 text-[12.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                scope === opt.value
                  ? 'bg-[var(--accent-bg)] text-[var(--accent)]'
                  : 'text-[var(--text)] hover:text-[var(--text-h)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 max-w-3xl">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-center">
            <p className="text-[15px] font-medium text-[var(--text-h)]">Nothing to show</p>
            <p className="text-sm text-[var(--text)]">Nothing logged under this filter yet.</p>
          </div>
        ) : (
          <ul className="relative m-0 list-none p-0">
            {/* One continuous line behind every avatar, rather than a
                separate segment per row — that's what keeps it unbroken
                from the first avatar to the last instead of stopping
                short at each row's own padding. z-10 on each row (see
                ActivityRow) draws the avatars on top of it. */}
            <span aria-hidden="true" className="absolute top-7 bottom-7 left-4 z-0 w-0.5 bg-[var(--accent-border)]" />
            {filtered.map((item) => (
              <ActivityRow key={item.id} item={item} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export default Activity