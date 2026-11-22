/**
 * client/src/pages/Invitations.jsx
 * Purpose: Render the Invitations page where users review, accept, decline, or preview project invitations addressed to them.
 * Fits in: Hash route `#invitations` (reached from the Dashboard sidebar "Review" pill or direct navigation). Renders a two-tab view (Received / Sent), search + sort controls, a list of invitation cards, a summary aside, and a project-preview modal. Uses `PreviewProjectModal`, `InvitationCard`, `AvatarStack` components defined in this file. No backend endpoint exists yet — data is hardcoded in `initialReceived`; `handleAccept`/`handleDecline` are local-state only (TODOs note where API calls go).
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-20 (origin branch UserDashboardSprint2-Laurat, commit "Add an Invitations page with tabs, search/sort, and a project preview modal, and wire the dashboard's Review pill to it")
 * Contributors: Laurat Koki (1 commit)
 */

import { useEffect, useRef, useState } from 'react'
import { FolderIcon } from '../components/dashboard/dashboardIcons'

// Temporary invitations until the backend exposes "invitations addressed to
// me" (today Project.invites is just a list of invited emails on each
// project — there's no per-user inbox endpoint yet). Swap this for a fetch
// to something like GET /api/dashboard/my-invitations once that exists.
const initialReceived = [
  {
    id: 1,
    initials: 'DS',
    avatarBg: '#E5E7EB',
    avatarColor: 'var(--text-h)',
    projectName: 'Design Systems Guild',
    category: 'Design',
    categoryBg: 'rgba(59,130,246,0.12)',
    categoryColor: '#2563EB',
    role: 'Developer',
    invitedBy: 'Darwin',
    theirRole: 'Project Manager',
    invitedAgo: '2 days ago',
    memberCount: 6,
    description:
      'A shared component library and visual language used across every team project — join to help define and review the design system.',
    openTasks: 18,
    lastActivity: '2h ago',
    avatarStack: ['DM', 'AK', 'SL'],
    extraMembers: 3,
  },
  {
    id: 2,
    initials: 'MS',
    avatarBg: '#EDE9FE',
    avatarColor: '#6D28D9',
    projectName: 'Marketing Site Revamp',
    category: 'Marketing',
    categoryBg: 'rgba(168,85,247,0.12)',
    categoryColor: '#9333EA',
    role: 'Project Manager',
    invitedBy: 'Chidi',
    theirRole: 'Owner',
    invitedAgo: 'yesterday',
    memberCount: 4,
    description:
      'Rebuilding the public marketing site in React — invited as a contributor to the homepage and pricing page.',
    openTasks: 6,
    lastActivity: 'yesterday',
    avatarStack: ['CH', 'MI', 'JR'],
    extraMembers: 1,
  },
]

// Cycled per avatar so a stack of initials reads as distinct people,
// not one repeated accent-green blob.
const AVATAR_PALETTE = ['#0F766E', '#7C3AED', '#2563EB', '#D97706', '#DB2777']

// Each project role gets its own badge color instead of every role
// showing the same brand green.
const ROLE_STYLES = {
  Developer: { border: 'var(--border-strong)', color: 'var(--text-h)' },
  Observer: { border: '#0F766E', color: '#0F766E' },
  'Project Manager': { border: '#2563EB', color: '#2563EB' },
  Owner: { border: '#D97706', color: '#D97706' },
}
function getRoleStyle(role) {
  return ROLE_STYLES[role] || { border: 'var(--accent-border)', color: 'var(--accent)' }
}

/**
 * AvatarStack — renders a horizontal stack of circular initials avatars with overlap,
 * plus an optional "+N" badge for additional members beyond the shown initials.
 * Props:
 *   - initials: string[] — array of 2-3 character initials for each member to show
 *   - extra: number — count of additional members not shown in the stack
 * Accessibility: aria-hidden="true" because the stack is decorative; the member count
 * is conveyed in text elsewhere in the invitation card.
 */
function AvatarStack({ initials, extra }) {
  return (
    <div className="flex items-center" aria-hidden="true">
      {initials.map((item, index) => (
        <span
          key={item}
          className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg)] text-[10px] font-semibold text-white"
          style={{ marginLeft: index === 0 ? 0 : -8, background: AVATAR_PALETTE[index % AVATAR_PALETTE.length] }}
        >
          {item}
        </span>
      ))}
      {extra > 0 && (
        <span
          className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg)] bg-[var(--code-bg)] text-[10px] font-semibold text-[var(--text)]"
          style={{ marginLeft: -8 }}
        >
          +{extra}
        </span>
      )}
    </div>
  )
}

/**
 * PreviewProjectModal — accessible modal dialog showing full project details for an invitation.
 * Implements focus trap (Tab cycles within dialog, Escape closes), restores focus to
 * the trigger on close, and uses proper ARIA roles (role="dialog", aria-modal="true",
 * aria-labelledby). Renders project category badge, name, description, key metadata
 * (added by, their role, your role, team size, invited date), and Accept/Decline/Cancel buttons.
 * Props:
 *   - invitation: object — the invitation data from initialReceived
 *   - onClose: () => void — closes the modal
 *   - onAccept: (invitation) => void — accepts the invitation
 *   - onDecline: (invitation) => void — declines the invitation
 */
function PreviewProjectModal({ invitation, onClose, onAccept, onDecline }) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)

  // Focus management: on mount, focus the close button (first focusable in the dialog's
  // visual order that isn't the Accept button). On unmount, restore focus to the element
  // that had it before the modal opened (the "Preview project" link).
  useEffect(() => {
    const previousFocus = document.activeElement
    closeButtonRef.current?.focus()
    return () => previousFocus?.focus()
  }, [])

  // Keyboard navigation: Escape closes; Tab/Shift+Tab cycles focus within the dialog's
  // focusable elements (buttons and links) — standard focus trap pattern.
  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key !== 'Tab') return

    const elements = dialogRef.current?.querySelectorAll('button:not(:disabled), a[href]')
    if (!elements?.length) return

    const first = elements[0]
    const last = elements[elements.length - 1]

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    // ---- Section: Modal backdrop + dialog container ----
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-project-title"
        onKeyDown={handleKeyDown}
        className="w-full max-w-[420px] rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 text-left shadow-xl"
      >
        {/* ---- Section: Dialog header (category badge + close button) ---- */}
        <div className="flex items-start justify-between gap-4">
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ background: invitation.categoryBg, color: invitation.categoryColor }}
          >
            {invitation.category}
          </span>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close project preview"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text)] transition hover:bg-[var(--code-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ---- Section: Project title + description ---- */}
        <h2 id="preview-project-title" className="mt-3 text-[19px] font-semibold text-[var(--text-h)]">
          {invitation.projectName}
        </h2>
        <p className="mt-2 text-[13px] leading-5 text-[var(--text)]">{invitation.description}</p>

        {/* ---- Section: Metadata definition list ---- */}
        <dl className="mt-4 flex flex-col gap-2 border-t border-[var(--border)] pt-4 text-[13px]">
          {[
            ['Added by', invitation.invitedBy],
            ['Their role', invitation.theirRole],
            ['Your role if you accept', invitation.role],
            ['Team size', `${invitation.memberCount} members`],
            ['Invited', invitation.invitedAgo],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-[var(--text)]">{label}</dt>
              <dd className="m-0 font-semibold text-[var(--text-h)]">{value}</dd>
            </div>
          ))}
        </dl>

        {/* ---- Section: Primary actions (Accept / Decline) ---- */}
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={() => onAccept(invitation)}
            className="flex-1 inline-flex h-10 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Accept invitation
          </button>
          <button
            type="button"
            onClick={() => onDecline(invitation)}
            className="flex-1 inline-flex h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Decline
          </button>
        </div>

        {/* ---- Section: Secondary action (Cancel) ---- */}
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full text-center text-[13px] font-medium text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Cancel
        </button>
      </section>
    </div>
  )
}

/**
 * InvitationCard — renders a single invitation as a list item with project info,
 * role badge, description, activity summary, avatar stack, and action buttons.
 * Props:
 *   - invitation: object — invitation data from initialReceived
 *   - onAccept: (invitation) => void — handler for Accept button
 *   - onDecline: (invitation) => void — handler for Decline button
 *   - onPreview: (invitation) => void — handler for "Preview project" link (opens modal)
 * Accessibility: uses semantic <li>, buttons with focus-visible styles, role badge
 * uses color + border (not color alone) for status distinction.
 */
function InvitationCard({ invitation, onAccept, onDecline, onPreview }) {
  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
      {/* ---- Section: Top row (avatar, project name/category, role badge) ---- */}
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold"
          style={{ background: invitation.avatarBg, color: invitation.avatarColor }}
        >
          {invitation.initials}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="m-0 text-[15px] font-semibold text-[var(--text-h)]">{invitation.projectName}</p>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ background: invitation.categoryBg, color: invitation.categoryColor }}
            >
              {invitation.category}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-[var(--text)]">
            Invited by {invitation.invitedBy} · {invitation.invitedAgo} · {invitation.memberCount} members
          </p>
        </div>

        <span
          className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase"
          style={{ borderColor: getRoleStyle(invitation.role).border, color: getRoleStyle(invitation.role).color }}
        >
          {invitation.role}
        </span>
      </div>

      {/* ---- Section: Description + activity summary ---- */}
      <p className="mt-3 text-[13px] leading-5 text-[var(--text)]">{invitation.description}</p>
      <p className="mt-2 text-[12px] text-[var(--text)]">
        {invitation.openTasks} open tasks · last activity {invitation.lastActivity}
      </p>

      {/* ---- Section: Bottom row (avatar stack + action buttons) ---- */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AvatarStack initials={invitation.avatarStack} extra={invitation.extraMembers} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAccept(invitation)}
            className="inline-flex h-9 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Accept invitation
          </button>
          <button
            type="button"
            onClick={() => onDecline(invitation)}
            className="inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => onPreview(invitation)}
            className="ml-1 text-[13px] font-medium text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Preview project
          </button>
        </div>
      </div>
    </li>
  )
}

/**
 * Invitations — main page component for the Invitations route (#invitations).
 * State:
 *   - received: array — current list of pending invitations (starts from initialReceived)
 *   - activeTab: 'received' | 'sent' — which tab is selected
 *   - search: string — search query for filtering by project name
 *   - sortOrder: 'newest' | 'oldest' — sort direction by invitation id (proxy for date)
 *   - message: string — toast-style status message (dismissible)
 *   - previewInvitation: object|null — invitation being previewed in modal
 * Handlers:
 *   - handleAccept: removes invitation from list, sets success message, closes modal
 *   - handleDecline: removes invitation from list, sets message, closes modal
 *   - handleAcceptAll: accepts all visible invitations at once (local only)
 * Derived:
 *   - search_: trimmed lowercase search term
 *   - visibleReceived: filtered + sorted received invitations
 * Renders: back link, header, Accept All button (Received tab only), message toast,
 * tab list (Received/Sent), search + sort controls, invitation list or empty state,
 * summary aside (stats + info card), and PreviewProjectModal when previewInvitation is set.
 * TODOs: wire handleAccept/handleDecline to real backend endpoints when available.
 */
function Invitations() {
  const [received, setReceived] = useState(initialReceived)
  const [activeTab, setActiveTab] = useState('received')
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [message, setMessage] = useState('')
  const [previewInvitation, setPreviewInvitation] = useState(null)

  // TODO: wire to a real endpoint (e.g. POST /api/projects/:id/invite/accept)
  // once invitations are tracked per-user on the backend.
  function handleAccept(invitation) {
    setReceived((current) => current.filter((item) => item.id !== invitation.id))
    setMessage(`You joined ${invitation.projectName}.`)
    setPreviewInvitation(null)
  }

  // TODO: wire to a real endpoint (e.g. POST /api/projects/:id/invite/decline)
  // once invitations are tracked per-user on the backend.
  function handleDecline(invitation) {
    setReceived((current) => current.filter((item) => item.id !== invitation.id))
    setMessage(`Declined the invitation to ${invitation.projectName}.`)
    setPreviewInvitation(null)
  }

  function handleAcceptAll() {
    received.forEach((invitation) => setMessage(`You joined ${invitation.projectName}.`))
    setMessage(`Accepted all ${received.length} invitations.`)
    setReceived([])
  }

  // Derived: trimmed lowercase search term for case-insensitive filtering.
  const search_ = search.trim().toLowerCase()
  // Derived: filter received invitations by project name, then sort by id
  // (newest = higher id first, oldest = lower id first).
  const visibleReceived = received
    .filter((invitation) => invitation.projectName.toLowerCase().includes(search_))
    .sort((a, b) => (sortOrder === 'newest' ? b.id - a.id : a.id - b.id))

  return (
    // ---- Section: Page container + back link ----
    <div className="w-full py-8" style={{ padding: '32px clamp(20px, 4vw, 56px) 40px' }}>
      <a
        href="#home"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <span aria-hidden="true">←</span> Back to dashboard
      </a>

      {/* ---- Section: Header + Accept All button ---- */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-8 tracking-tight text-[var(--text-h)]">
            Invitations
          </h1>
          <p className="mt-1.5 text-sm whitespace-nowrap text-[var(--text)]">
            Someone has to say yes before you're added to a project — review what you're being asked to join below.
          </p>
        </div>

        {activeTab === 'received' && received.length > 0 && (
          <button
            type="button"
            onClick={handleAcceptAll}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 text-[13px] font-semibold text-[var(--accent)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Accept all ({received.length})
          </button>
        )}
      </div>

      {/* ---- Section: Status message toast (dismissible, announced via role="status") ---- */}
      {message && (
        <div
          role="status"
          className="mt-5 flex items-center justify-between gap-3 rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-2.5 text-[13px] text-[var(--text-h)]"
        >
          <p className="m-0">{message}</p>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Dismiss message"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text)] hover:bg-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      )}

      {/* ---- Section: Tab list (Received / Sent) ---- */}
      <div role="tablist" aria-label="Invitations" className="mt-6 flex gap-6 border-b border-[var(--border)]">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'received'}
          onClick={() => setActiveTab('received')}
          className={`-mb-px border-b-2 pb-2.5 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            activeTab === 'received'
              ? 'border-[var(--accent)] text-[var(--text-h)]'
              : 'border-transparent text-[var(--text)] hover:text-[var(--text-h)]'
          }`}
        >
          Received ({received.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sent'}
          onClick={() => setActiveTab('sent')}
          className={`-mb-px border-b-2 pb-2.5 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            activeTab === 'sent'
              ? 'border-[var(--accent)] text-[var(--text-h)]'
              : 'border-transparent text-[var(--text)] hover:text-[var(--text-h)]'
          }`}
        >
          Sent (0)
        </button>
      </div>

      {/* ---- Section: Search + Sort controls + Invitation list / empty state ---- */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_260px]">
        <div>
          <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text)]"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4-4" />
                </svg>
                <label htmlFor="invitations-search" className="sr-only">
                  Search invitations by project name
                </label>
                <input
                  id="invitations-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search invitations by project name…"
                  className="h-10 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] pr-3 pl-9 text-[13px] text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                />
              </div>

              <label htmlFor="invitations-sort" className="sr-only">
                Sort invitations
              </label>
              <select
                id="invitations-sort"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="h-10 shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[13px] text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>

          {activeTab === 'received' ? (
            visibleReceived.length === 0 ? (
              <div className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
                <p className="text-[15px] font-medium text-[var(--text-h)]">No pending invitations</p>
                <p className="text-sm text-[var(--text)]">
                  You're all caught up — new invitations will show up here.
                </p>
              </div>
            ) : (
              <ul className="mt-6 flex flex-col gap-3">
                {visibleReceived.map((invitation) => (
                  <InvitationCard
                    key={invitation.id}
                    invitation={invitation}
                    onAccept={handleAccept}
                    onDecline={handleDecline}
                    onPreview={setPreviewInvitation}
                  />
                ))}
              </ul>
            )
          ) : (
            <div className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-[var(--text-h)]">No sent invitations</p>
              <p className="text-sm text-[var(--text)]">
                Invitations you send to collaborators from a project's Members page will show up here.
              </p>
            </div>
          )}
        </div>

        {/* ---- Section: Summary aside (stats card + info card) ---- */}
        <aside aria-label="Invitations summary" className="flex flex-col gap-4">
          <div
            className="rounded-xl p-5 text-white"
            style={{ background: 'linear-gradient(160deg, #04140F 0%, #0B2B22 55%, #00684A 100%)' }}
          >
            <span
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ background: 'rgba(0,237,100,0.18)' }}
            >
              <FolderIcon size={17} color="#fff" strokeWidth={2} />
            </span>
            <p className="mt-2 text-[15px] font-semibold">Your invitations</p>
            <p className="mt-1.5 text-[13px] leading-5 opacity-80">
              Joining a project gives you access to its tasks, files, and team conversations.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3 text-[13px]">
              <span className="opacity-80">Pending invitations</span>
              <span className="font-semibold">{received.length}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-bg)] p-5">
            <p className="text-[14px] font-semibold text-[var(--text-h)]">You're in control</p>
            <p className="mt-1.5 text-[13px] leading-5 text-[var(--text)]">
              Nobody is added to a project without accepting an invite first — project owners won't be notified
              until you accept or decline.
            </p>
          </div>
        </aside>
      </div>

      {/* ---- Section: Preview project modal (conditional) ---- */}
      {previewInvitation && (
        <PreviewProjectModal
          invitation={previewInvitation}
          onClose={() => setPreviewInvitation(null)}
          onAccept={handleAccept}
          onDecline={handleDecline}
        />
      )}
    </div>
  )
}

export default Invitations