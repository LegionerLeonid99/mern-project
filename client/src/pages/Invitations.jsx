import { useCallback, useEffect, useRef, useState } from 'react'
import { FolderIcon } from '../components/dashboard/dashboardIcons'
import {
  fetchMyInvitations,
  acceptInvitation,
  declineInvitation,
  fetchMySentInvitations,
  cancelSentInvitation,
} from '../api/dashboard'

// Cycled per avatar so a stack of initials reads as distinct people,
// not one repeated accent-green blob.
const AVATAR_PALETTE = ['#0F766E', '#7C3AED', '#2563EB', '#D97706', '#DB2777']

// Each project role gets its own badge color instead of every role
// showing the same brand green.
const ROLE_STYLES = {
  developer: { border: 'var(--border-strong)', color: 'var(--text-h)' },
  observer: { border: '#0F766E', color: '#0F766E' },
  'project manager': { border: '#2563EB', color: '#2563EB' },
  owner: { border: '#D97706', color: '#D97706' },
}
function getRoleStyle(role) {
  return ROLE_STYLES[role] || { border: 'var(--accent-border)', color: 'var(--accent)' }
}
function formatRole(role) {
  return role.replace(/\b\w/g, (c) => c.toUpperCase())
}
function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}

// "3 days ago" / "just now" from an ISO date string. No backend field for
// this — it's computed client-side from invitedAt, same as elsewhere
// (e.g. Activity.jsx's avatarColor hashing) favors small local helpers
// over a shared util for one-off display formatting.
function timeAgo(isoDate) {
  if (!isoDate) return 'recently'
  const diffMs = Date.now() - new Date(isoDate).getTime()
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  const months = Math.floor(days / 30)
  return `${months} month${months === 1 ? '' : 's'} ago`
}

function AvatarStack({ initials, extra }) {
  return (
    <div className="flex items-center" aria-hidden="true">
      {initials.map((item, index) => (
        <span
          key={item + index}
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

function PreviewProjectModal({ invitation, onClose, onAccept, onDecline, busy }) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)

  useEffect(() => {
    const previousFocus = document.activeElement
    closeButtonRef.current?.focus()
    return () => previousFocus?.focus()
  }, [])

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-project-title"
        onKeyDown={handleKeyDown}
        className="w-full max-w-[420px] rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 text-left shadow-xl"
      >
        <div className="flex items-start justify-end">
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

        <h2 id="preview-project-title" className="mt-1 text-[19px] font-semibold text-[var(--text-h)]">
          {invitation.projectName}
        </h2>
        {invitation.description && (
          <p className="mt-2 text-[13px] leading-5 text-[var(--text)]">{invitation.description}</p>
        )}

        <dl className="mt-4 flex flex-col gap-2 border-t border-[var(--border)] pt-4 text-[13px]">
          {[
            ['Invited by', invitation.invitedByName || 'A project owner'],
            ['Your role if you accept', formatRole(invitation.role)],
            ['Team size', `${invitation.memberCount} member${invitation.memberCount === 1 ? '' : 's'}`],
            ['Invited', invitation.invitedAgo],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-[var(--text)]">{label}</dt>
              <dd className="m-0 font-semibold text-[var(--text-h)]">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(invitation)}
            className="flex-1 inline-flex h-10 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
          >
            Accept invitation
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecline(invitation)}
            className="flex-1 inline-flex h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
          >
            Decline
          </button>
        </div>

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

function InvitationCard({ invitation, onAccept, onDecline, onPreview, busy }) {
  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-bg)] text-[13px] font-semibold text-[var(--accent)]"
        >
          {initialsOf(invitation.projectName)}
        </span>

        <div className="min-w-0 flex-1">
          <p className="m-0 text-[15px] font-semibold text-[var(--text-h)]">{invitation.projectName}</p>
          <p className="mt-1 text-[13px] text-[var(--text)]">
            Invited by {invitation.invitedByName || 'a project owner'} · {invitation.invitedAgo} ·{' '}
            {invitation.memberCount} member{invitation.memberCount === 1 ? '' : 's'}
          </p>
        </div>

        <span
          className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase"
          style={{ borderColor: getRoleStyle(invitation.role).border, color: getRoleStyle(invitation.role).color }}
        >
          {formatRole(invitation.role)}
        </span>
      </div>

      {invitation.description && (
        <p className="mt-3 text-[13px] leading-5 text-[var(--text)]">{invitation.description}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AvatarStack
            initials={invitation.memberNames.slice(0, 4).map(initialsOf)}
            extra={Math.max(0, invitation.memberCount - 4)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(invitation)}
            className="inline-flex h-9 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
          >
            Accept invitation
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecline(invitation)}
            className="inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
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

function SentInvitationRow({ invitation, onCancel, busy }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[14px] font-semibold text-[var(--text-h)]">{invitation.email}</p>
        <p className="mt-0.5 text-[12.5px] text-[var(--text)]">
          {invitation.projectName} · invited {invitation.invitedAgo}
        </p>
      </div>

      <span
        className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase"
        style={{ borderColor: getRoleStyle(invitation.role).border, color: getRoleStyle(invitation.role).color }}
      >
        {formatRole(invitation.role)}
      </span>

      <button
        type="button"
        disabled={busy}
        onClick={() => onCancel(invitation)}
        className="shrink-0 inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
      >
        Cancel invite
      </button>
    </li>
  )
}

function Invitations() {
  const [received, setReceived] = useState([])
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [activeTab, setActiveTab] = useState('received')
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [message, setMessage] = useState('')
  const [previewInvitation, setPreviewInvitation] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const [sent, setSent] = useState([])
  const [sentStatus, setSentStatus] = useState('loading') // loading | ready | error
  const [sentBusyEmail, setSentBusyEmail] = useState(null)

  // .then()/.catch() rather than async/await (same style as
  // MainContent.jsx's checkProjects) so the setState calls happen inside
  // callbacks, not the effect's own synchronous call stack
  // (react-hooks/set-state-in-effect).
  const load = useCallback(() => {
    fetchMyInvitations()
      .then((data) => {
        setReceived(
          data.map((item) => ({
            ...item,
            invitedAgo: timeAgo(item.invitedAt),
          }))
        )
        setStatus('ready')
      })
      .catch(() => {
        setStatus('error')
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const loadSent = useCallback(() => {
    fetchMySentInvitations()
      .then((data) => {
        setSent(
          data.map((item) => ({
            ...item,
            // Each sent invite's own project + email pair is its stable
            // key — unlike received invites there's no single project id
            // per row, since one project can have several pending invites.
            key: `${item.projectId}:${item.email}`,
            invitedAgo: timeAgo(item.invitedAt),
          }))
        )
        setSentStatus('ready')
      })
      .catch(() => {
        setSentStatus('error')
      })
  }, [])

  useEffect(() => {
    loadSent()
  }, [loadSent])

  async function handleCancelSent(invitation) {
    setSentBusyEmail(invitation.key)
    try {
      await cancelSentInvitation(invitation.projectId, invitation.email)
      setSent((current) => current.filter((item) => item.key !== invitation.key))
      setMessage(`Cancelled the invitation to ${invitation.email}.`)
    } catch (error) {
      setMessage(error.message || 'Could not cancel that invitation.')
    } finally {
      setSentBusyEmail(null)
    }
  }

  async function handleAccept(invitation) {
    setBusyId(invitation.id)
    try {
      await acceptInvitation(invitation.id)
      setReceived((current) => current.filter((item) => item.id !== invitation.id))
      setMessage(`You joined ${invitation.projectName}.`)
      setPreviewInvitation(null)
      window.dispatchEvent(new Event('projectschange'))
    } catch (error) {
      setMessage(error.message || 'Could not accept that invitation.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDecline(invitation) {
    setBusyId(invitation.id)
    try {
      await declineInvitation(invitation.id)
      setReceived((current) => current.filter((item) => item.id !== invitation.id))
      setMessage(`Declined the invitation to ${invitation.projectName}.`)
      setPreviewInvitation(null)
    } catch (error) {
      setMessage(error.message || 'Could not decline that invitation.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleAcceptAll() {
    const toAccept = received
    for (const invitation of toAccept) {
      // Sequential on purpose: each accept mutates `received`, so running
      // them concurrently could race on that state update.
      await handleAccept(invitation)
    }
    setMessage(`Accepted all ${toAccept.length} invitations.`)
  }

  const search_ = search.trim().toLowerCase()
  const visibleReceived = received
    .filter((invitation) => invitation.projectName.toLowerCase().includes(search_))
    .sort((a, b) =>
      sortOrder === 'newest'
        ? new Date(b.invitedAt) - new Date(a.invitedAt)
        : new Date(a.invitedAt) - new Date(b.invitedAt)
    )

  const visibleSent = sent
    .filter(
      (invitation) =>
        invitation.projectName.toLowerCase().includes(search_) ||
        invitation.email.toLowerCase().includes(search_)
    )
    .sort((a, b) =>
      sortOrder === 'newest'
        ? new Date(b.invitedAt) - new Date(a.invitedAt)
        : new Date(a.invitedAt) - new Date(b.invitedAt)
    )

  return (
    <div className="w-full py-8" style={{ padding: '32px clamp(20px, 4vw, 56px) 40px' }}>
      <a
        href="#home"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        <span aria-hidden="true">←</span> Back to dashboard
      </a>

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
          Sent ({sent.length})
        </button>
      </div>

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
            status === 'loading' ? (
              <div role="status" className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
                <p className="text-[15px] font-medium text-[var(--text-h)]">Loading invitations…</p>
              </div>
            ) : status === 'error' ? (
              <div role="alert" className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
                <p className="text-[15px] font-medium text-[var(--text-h)]">Could not load invitations</p>
                <p className="text-sm text-[var(--text)]">Check that the backend is running, then try again.</p>
                <button
                  type="button"
                  onClick={() => {
                    setStatus('loading')
                    load()
                  }}
                  className="mt-2 inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  Retry
                </button>
              </div>
            ) : visibleReceived.length === 0 ? (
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
                    busy={busyId === invitation.id}
                  />
                ))}
              </ul>
            )
          ) : sentStatus === 'loading' ? (
            <div role="status" className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-[var(--text-h)]">Loading sent invitations…</p>
            </div>
          ) : sentStatus === 'error' ? (
            <div role="alert" className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-[var(--text-h)]">Could not load sent invitations</p>
              <p className="text-sm text-[var(--text)]">Check that the backend is running, then try again.</p>
              <button
                type="button"
                onClick={() => {
                  setSentStatus('loading')
                  loadSent()
                }}
                className="mt-2 inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-[13px] font-medium text-[var(--text-h)] hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Retry
              </button>
            </div>
          ) : visibleSent.length === 0 ? (
            <div className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-14 text-center">
              <p className="text-[15px] font-medium text-[var(--text-h)]">No sent invitations</p>
              <p className="text-sm text-[var(--text)]">
                Invitations you send to collaborators from a project's Members page will show up here.
              </p>
            </div>
          ) : (
            <ul className="mt-6 flex flex-col gap-3">
              {visibleSent.map((invitation) => (
                <SentInvitationRow
                  key={invitation.key}
                  invitation={invitation}
                  onCancel={handleCancelSent}
                  busy={sentBusyEmail === invitation.key}
                />
              ))}
            </ul>
          )}
        </div>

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

      {previewInvitation && (
        <PreviewProjectModal
          invitation={previewInvitation}
          onClose={() => setPreviewInvitation(null)}
          onAccept={handleAccept}
          onDecline={handleDecline}
          busy={busyId === previewInvitation.id}
        />
      )}
    </div>
  )
}

export default Invitations