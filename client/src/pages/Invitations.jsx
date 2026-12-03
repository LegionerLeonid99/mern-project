// client/src/pages/Invitations.jsx
// SPRINT 3 - Secure project invitation management.
//
// Two tabs:
//   Received - invitations sent to the signed-in user's email.
//              They load automatically from the backend, and a
//              private link can also be pasted to load one.
//   Sent     - invitations sent from projects the user manages,
//              with one-click Cancel invite support.
//
// Tokens only live in memory (a ref), never in browser storage.

import { useCallback, useEffect, useRef, useState } from 'react'
import { authHeaders } from '../api/auth'
import { cancelSentInvitation } from '../api/dashboard'
import { FolderIcon } from '../components/dashboard/dashboardIcons'
import useDialog from '../utils/useKanbanDialog.js'

const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5001'
).replace(/\/$/, '')

const primaryButton =
  'rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

const secondaryButton =
  'rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2.5 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--code-bg)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

const inputStyle =
  'rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-3 text-sm text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]'

const ROLE_STYLES = {
  developer: { border: 'var(--border-strong)', color: 'var(--text-h)' },
  observer: { border: 'var(--accent-border)', color: 'var(--accent)' },
  'project manager': { border: 'light-dark(#2563EB, #93C5FD)', color: 'light-dark(#2563EB, #93C5FD)' },
  owner: { border: 'light-dark(#B45309, #FFA948)', color: 'light-dark(#B45309, #FFA948)' },
}

function getRoleStyle(role) {
  return ROLE_STYLES[role] || { border: 'var(--accent-border)', color: 'var(--accent)' }
}

function formatDate(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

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

function displayRole(role) {
  if (!role) return 'Not available'
  if (role.toLowerCase() === 'ui designer') return 'UI Designer'
  return role.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

// SPRINT 6 - History tab's date-range filter (checklist #12).
// <input type="date"> works in YYYY-MM-DD, local time — toISODate() below
// is how a quick-range preset fills the two date fields.
function toISODate(date) {
  return date.toISOString().slice(0, 10)
}

const HISTORY_PRESETS = [
  { key: '7days', label: 'Last 7 days', days: 7 },
  { key: '30days', label: 'Last 30 days', days: 30 },
  { key: 'month', label: 'This month' },
  { key: 'all', label: 'All time' },
]

// Returns the { from, to } a given preset means today, or null for 'all'
// (an empty range = no filter). Used both to fill the date fields when a
// chip is clicked and to work out which chip (if any) the CURRENT dates
// already match, so the active chip stays highlighted after a page reload.
function rangeForPreset(key) {
  const today = new Date()
  if (key === 'all') return { from: '', to: '' }
  if (key === 'month') {
    return {
      from: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)),
      to: toISODate(today),
    }
  }
  const preset = HISTORY_PRESETS.find((item) => item.key === key)
  if (!preset?.days) return null
  const from = new Date(today)
  from.setDate(from.getDate() - (preset.days - 1))
  return { from: toISODate(from), to: toISODate(today) }
}

function matchingPreset(from, to) {
  return (
    HISTORY_PRESETS.find((preset) => {
      const range = rangeForPreset(preset.key)
      return range && range.from === from && range.to === to
    })?.key || null
  )
}

const HISTORY_STATUS_STYLES = {
  accepted: {
    border: 'var(--accent-border)',
    bg: 'var(--accent-bg)',
    color: 'var(--accent)',
    label: 'Accepted',
  },
  declined: {
    border: 'var(--danger)',
    bg: 'color-mix(in srgb, var(--danger) 12%, transparent)',
    color: 'var(--danger)',
    label: 'Declined',
  },
  cancelled: {
    border: 'var(--border-strong)',
    bg: 'var(--code-bg)',
    color: 'var(--text)',
    label: 'Cancelled',
  },
  expired: {
    border: 'light-dark(#B45309, #FFA948)',
    bg: 'color-mix(in srgb, light-dark(#B45309, #FFA948) 12%, transparent)',
    color: 'light-dark(#B45309, #FFA948)',
    label: 'Expired',
  },
}

function HistoryStatusBadge({ status }) {
  const style = HISTORY_STATUS_STYLES[status] || HISTORY_STATUS_STYLES.cancelled
  return (
    <span
      className="rounded-full border px-3 py-1 text-xs font-semibold"
      style={{ borderColor: style.border, background: style.bg, color: style.color }}
    >
      {style.label}
    </span>
  )
}

async function invitationRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: authHeaders({
      'Content-Type': 'application/json',
      ...options.headers,
    }),
    cache: 'no-store',
  })

  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.ok) {
    throw new Error(result?.error || 'The invitation request failed.')
  }

  return result.data
}

function parseInvitationLink(value) {
  try {
    const url = new URL(value.trim())
    const fragment = url.hash.includes('?')
      ? new URLSearchParams(url.hash.split('?')[1])
      : new URLSearchParams()

    const projectId = url.searchParams.get('inviteProject') || fragment.get('inviteProject')
    const token = url.searchParams.get('inviteToken') || fragment.get('inviteToken')

    if (!projectId || !token || !/^[a-f0-9]{24}$/i.test(projectId) || !/^[a-f0-9]{64}$/.test(token)) {
      return null
    }

    return { projectId, token }
  } catch {
    return null
  }
}

function StatusBadge({ status }) {
  const expired = status === 'expired'
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
        expired
          ? 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]'
          : 'border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]'
      }`}
    >
      {expired ? 'Expired' : 'Pending'}
    </span>
  )
}

function PreviewProjectModal({
  invitation,
  busy,
  error,
  onClose,
  onAccept,
  onDecline,
}) {
  const dialogRef = useDialog()
  const closeRef = useRef(null)

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  const details = [
    ['Added by', invitation.inviterName || invitation.invitedBy || 'Project team'],
    ['Their role', displayRole(invitation.inviterRole)],
    ['Your role if you accept', displayRole(invitation.role)],
    ['Team size', `${invitation.memberCount ?? invitation.teamSize ?? 0} member(s)`],
    ['Invited', formatDate(invitation.invitedAt)],
    ['Expires', formatDate(invitation.expiresAt)],
  ]

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="invitation-preview-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose()
        }
      }}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:p-6 text-left text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between">
        <StatusBadge status={invitation.status} />
        <button
          ref={closeRef}
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Close project preview"
          className="min-h-9 min-w-9 rounded-md px-3 py-1 text-xl text-[var(--text)] hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          ×
        </button>
      </div>

      <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-bg)] text-[var(--accent)]">
        <FolderIcon size={25} />
      </div>

      <h2 id="invitation-preview-title" className="mt-4 text-2xl font-semibold text-[var(--text-h)]">
        {invitation.projectName}
      </h2>

      <p className="mt-2 text-sm leading-6 text-[var(--text)]">
        {invitation.projectDescription || invitation.description || 'No project description available.'}
      </p>

      <dl className="mt-6 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-4">
        {details.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <dt className="text-sm text-[var(--text)]">{label}</dt>
            <dd className="text-right text-sm font-semibold text-[var(--text-h)]">{value}</dd>
          </div>
        ))}
      </dl>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] p-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}

      <p className="mt-4 text-sm text-[var(--text)]">
        You will only receive the permissions associated with your assigned project role.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onAccept(invitation)}
          className={`${primaryButton} flex-1`}
        >
          {busy ? 'Please wait...' : 'Accept invitation'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecline(invitation)}
          className={`${secondaryButton} flex-1`}
        >
          Decline
        </button>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={onClose}
        className="mt-4 min-h-9 w-full rounded-md py-1.5 text-center text-sm text-[var(--text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        Cancel
      </button>
    </dialog>
  )
}

function InvitationCard({ invitation, busy, onPreview, onAccept, onDecline }) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-bg)] text-[var(--accent)]">
          <FolderIcon />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--text-h)]">{invitation.projectName}</h3>
            <StatusBadge status={invitation.status} />
          </div>

          <p className="mt-1 break-all text-sm text-[var(--text)]">
            Invited by {invitation.inviterName || invitation.invitedBy || 'Project team'}
          </p>

          <p className="mt-2 text-sm font-medium text-[var(--accent)]">
            {displayRole(invitation.role)}
          </p>

          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--text)]">
            <span>Invited: {formatDate(invitation.invitedAt)}</span>
            <span>Expires: {formatDate(invitation.expiresAt)}</span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onAccept(invitation)}
              className={primaryButton}
            >
              Accept invitation
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecline(invitation)}
              className={secondaryButton}
            >
              Decline
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPreview(invitation)}
              className="min-h-9 rounded-md px-2 py-1.5 text-sm font-medium text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              Preview project
            </button>
          </div>
        </div>
      </div>
    </article>
  )
}

function SentInvitationRow({ invitation, onCancel, busy }) {
  const roleStyle = getRoleStyle(invitation.role)
  return (
    <article className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
      <div className="min-w-0 flex-1">
        <p className="m-0 break-all text-[14px] font-semibold text-[var(--text-h)]">{invitation.email}</p>
        <p className="mt-0.5 text-[12.5px] text-[var(--text)]">
          {invitation.projectName} · invited {timeAgo(invitation.invitedAt)}
          {invitation.expiresAt ? ` · expires ${formatDate(invitation.expiresAt)}` : ''}
        </p>
      </div>

      <span
        className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
        style={{ borderColor: roleStyle.border, color: roleStyle.color }}
      >
        {displayRole(invitation.role)}
      </span>

      <StatusBadge status={invitation.status} />

      <button
        type="button"
        disabled={busy}
        onClick={() => onCancel(invitation)}
        className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[13px] font-medium text-[var(--text-h)] transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
      >
        {busy ? 'Cancelling...' : 'Cancel invite'}
      </button>
    </article>
  )
}

// SPRINT 6 - One row in the History tab (checklist #12). Unlike
// InvitationCard/SentInvitationRow, there's nothing to action here — the
// invitation's already resolved — so the whole row is just a button that
// opens HistoryDetailModal below instead of having its own Accept/Decline/
// Cancel buttons.
function HistoryInvitationRow({ entry, onOpen }) {
  const byLine =
    entry.direction === 'received'
      ? `You joined as ${displayRole(entry.role)}`
      : `Invited by ${entry.invitedBy || 'Project team'} · ${displayRole(entry.role)}`

  return (
    <button
      type="button"
      onClick={() => onOpen(entry)}
      className="flex w-full items-start gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5 text-left transition hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-bg)] text-[var(--accent)]">
        <FolderIcon />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-h)]">{entry.projectName}</h3>
          <HistoryStatusBadge status={entry.status} />
        </div>

        <p className="mt-1 break-all text-sm text-[var(--text)]">{byLine}</p>

        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--text)]">
          <span>Invited: {formatDate(entry.invitedAt)}</span>
          <span>
            {entry.status === 'accepted' && 'Accepted: '}
            {entry.status === 'declined' && 'Declined: '}
            {entry.status === 'cancelled' && 'Cancelled: '}
            {entry.status === 'expired' && 'Expired: '}
            {formatDate(entry.resolvedAt)}
          </span>
        </div>
      </div>
    </button>
  )
}

// SPRINT 6 - Read-only detail view for a History row. Deliberately not
// PreviewProjectModal with its buttons hidden — this has no Accept/Decline
// to offer (the invitation's already resolved), so it's its own, simpler
// modal: details only, Close only.
function HistoryDetailModal({ entry, onClose }) {
  const dialogRef = useDialog()
  const closeRef = useRef(null)

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  const details = [
    ['Role', displayRole(entry.role)],
    [entry.direction === 'received' ? 'Invited by' : 'Invited', entry.direction === 'received' ? (entry.invitedBy || 'Project team') : entry.email],
    ['Invited', formatDate(entry.invitedAt)],
    [
      entry.status === 'accepted'
        ? 'Accepted'
        : entry.status === 'declined'
          ? 'Declined'
          : entry.status === 'cancelled'
            ? 'Cancelled'
            : 'Expired',
      formatDate(entry.resolvedAt),
    ],
  ]

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="history-detail-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:p-6 text-left text-[var(--text-h)] shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between">
        <HistoryStatusBadge status={entry.status} />
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close invitation history detail"
          className="min-h-9 min-w-9 rounded-md px-3 py-1 text-xl text-[var(--text)] hover:bg-[var(--code-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          ×
        </button>
      </div>

      <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-bg)] text-[var(--accent)]">
        <FolderIcon size={25} />
      </div>

      <h2 id="history-detail-title" className="mt-4 text-2xl font-semibold text-[var(--text-h)]">
        {entry.projectName}
      </h2>

      <p className="mt-2 text-sm leading-6 text-[var(--text)]">
        {entry.direction === 'received'
          ? `You joined this project as ${displayRole(entry.role)}.`
          : `${entry.email} was invited as ${displayRole(entry.role)}.`}
      </p>

      <dl className="mt-6 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-4">
        {details.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <dt className="text-sm text-[var(--text)]">{label}</dt>
            <dd className="text-right text-sm font-semibold text-[var(--text-h)]">{value}</dd>
          </div>
        ))}
      </dl>

      <button
        type="button"
        onClick={onClose}
        className={`${secondaryButton} mt-6 w-full`}
      >
        Close
      </button>
    </dialog>
  )
}

function Invitations() {
  const [received, setReceived] = useState([])
  const [sent, setSent] = useState([])

  const [activeTab, setActiveTab] = useState('received')
  const tabRefs = useRef([])
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')

  const [invitationLink, setInvitationLink] = useState('')
  const [previewInvitation, setPreviewInvitation] = useState(null)

  const [loadingReceived, setLoadingReceived] = useState(true)
  const [receivedError, setReceivedError] = useState('')
  const [loadingSent, setLoadingSent] = useState(true)
  const [sentError, setSentError] = useState('')

  // SPRINT 6 - History tab (checklist #12): past invitations (accepted,
  // declined, cancelled, expired) plus its own date-range + direction
  // filter — see Invitations.history schema note, server/routes/invitationRoutes.js's
  // GET /history, and models/InvitationHistory.js for why Received/Sent
  // themselves didn't already have a usable date filter (they only ever
  // show currently-pending invites, which disappear the moment they're
  // resolved).
  const [history, setHistory] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [historyDirection, setHistoryDirection] = useState('all')
  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [historyDetail, setHistoryDetail] = useState(null)

  const [loadingPreview, setLoadingPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sentBusyKey, setSentBusyKey] = useState(null)

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // Private tokens stay in temporary memory only.
  const invitationTokens = useRef(new Map())

  const loadReceived = useCallback((signal) => {
    setLoadingReceived(true)
    setReceivedError('')
    return invitationRequest('/api/invitations/received', { signal })
      .then((data) => {
        if (!signal?.aborted) {
          setReceived(Array.isArray(data) ? data : [])
          invitationTokens.current.clear()
        }
      })
      .catch((err) => {
        if (!signal?.aborted) setReceivedError(err.message)
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingReceived(false)
      })
  }, [])

  const loadSent = useCallback((signal) => {
    setLoadingSent(true)
    setSentError('')
    return invitationRequest('/api/invitations/sent', { signal })
      .then((data) => {
        if (!signal?.aborted) {
          setSent(Array.isArray(data) ? data : [])
        }
      })
      .catch((err) => {
        if (!signal?.aborted) setSentError(err.message)
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingSent(false)
      })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    // Deferred a tick so the loaders' own setState calls do not run inside the effect body.
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      loadReceived(controller.signal)
      loadSent(controller.signal)
    })
    return () => controller.abort()
  }, [activeTab, loadReceived, loadSent])

  // SPRINT 6 - History loads separately from Received/Sent above because it
  // has its own filter params and needs to refetch whenever they change,
  // not just on mount/tab-switch.
  const loadHistory = useCallback((signal) => {
    setLoadingHistory(true)
    setHistoryError('')
    const params = new URLSearchParams()
    if (historyDirection !== 'all') params.set('direction', historyDirection)
    if (historyFrom) params.set('from', historyFrom)
    if (historyTo) params.set('to', historyTo)
    const query = params.toString()
    return invitationRequest(`/api/invitations/history${query ? `?${query}` : ''}`, { signal })
      .then((data) => {
        if (!signal?.aborted) setHistory(Array.isArray(data) ? data : [])
      })
      .catch((err) => {
        if (!signal?.aborted) setHistoryError(err.message)
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingHistory(false)
      })
  }, [historyDirection, historyFrom, historyTo])

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => {
      if (!controller.signal.aborted) loadHistory(controller.signal)
    })
    return () => controller.abort()
  }, [loadHistory])

  // Highlights the matching quick-range chip (or none, for a custom range
  // or 'All time') — recomputed from the dates themselves rather than
  // stored separately, so a page reload or a manually-typed date still
  // shows the right chip as selected.
  const activeHistoryPreset = historyFrom || historyTo ? matchingPreset(historyFrom, historyTo) : 'all'

  function applyHistoryPreset(key) {
    const range = rangeForPreset(key)
    if (!range) return
    setHistoryFrom(range.from)
    setHistoryTo(range.to)
  }

  async function handleLoadInvitation(event) {
    event.preventDefault()
    if (loadingPreview || busy || loadingReceived) return

    setMessage('')
    setError('')

    const parsed = parseInvitationLink(invitationLink)
    if (!parsed) {
      setError('Please enter a valid private invitation link.')
      return
    }

    setLoadingPreview(true)
    try {
      const invitation = await invitationRequest(`/api/invitations/${parsed.projectId}/preview`, {
        method: 'POST',
        body: JSON.stringify({ token: parsed.token }),
      })

      invitationTokens.current.set(invitation.projectId, parsed.token)
      setReceived((current) => [
        invitation,
        ...current.filter((item) => item.projectId !== invitation.projectId),
      ])
      setInvitationLink('')
      setPreviewInvitation(invitation)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingPreview(false)
    }
  }

  async function handleAccept(invitation) {
    if (busy || loadingPreview) return
    setError('')
    setMessage('')

    const token = invitationTokens.current.get(invitation.projectId)
    setBusy(true)

    try {
      const data = await invitationRequest(`/api/projects/${invitation.projectId}/accept-invitation`, {
        method: 'POST',
        body: JSON.stringify(token ? { token } : { source: 'inbox' }),
      })

      invitationTokens.current.delete(invitation.projectId)
      setReceived((current) => current.filter((item) => item.projectId !== invitation.projectId))
      setPreviewInvitation(null)

      localStorage.setItem('activeProjectId', data.projectId || invitation.projectId)
      localStorage.setItem('activeProjectName', data.projectName || invitation.projectName)

      window.dispatchEvent(new Event('projectschange'))
      window.dispatchEvent(new Event('activeprojectchange'))

      setMessage(
        `You successfully joined ${invitation.projectName} as ${displayRole(data.role || invitation.role)}.`,
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleDecline(invitation) {
    if (busy || loadingPreview) return
    setError('')
    setMessage('')

    const token = invitationTokens.current.get(invitation.projectId)
    setBusy(true)

    try {
      await invitationRequest(`/api/invitations/${invitation.projectId}/decline`, {
        method: 'POST',
        body: JSON.stringify(token ? { token } : { source: 'inbox' }),
      })

      invitationTokens.current.delete(invitation.projectId)
      setReceived((current) => current.filter((item) => item.projectId !== invitation.projectId))
      setPreviewInvitation(null)
      setMessage(`You declined the invitation to ${invitation.projectName}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleCancelSent(invitation) {
    const key = invitation.id || `${invitation.projectId}:${invitation.email}`
    setSentBusyKey(key)
    setError('')
    setMessage('')
    try {
      await cancelSentInvitation(invitation.projectId, invitation.email)
      setSent((current) =>
        current.filter(
          (item) => (item.id || `${item.projectId}:${item.email}`) !== key,
        ),
      )
      setMessage(`Cancelled the invitation to ${invitation.email}.`)
    } catch (err) {
      setError(err.message || 'Could not cancel that invitation.')
    } finally {
      setSentBusyKey(null)
    }
  }

  const pendingSent = sent.filter((item) => item.status === 'pending').length
  const expiredSent = sent.filter((item) => item.status === 'expired').length
  const currentInvitations =
    activeTab === 'received' ? received : activeTab === 'sent' ? sent : history
  const searchTerm = search.trim().toLowerCase()

  const visibleInvitations = currentInvitations
    .filter((invitation) =>
      [invitation.projectName, invitation.email, invitation.role].some((value) =>
        String(value || '').toLowerCase().includes(searchTerm),
      ),
    )
    .sort((a, b) => {
      const first = new Date(a.invitedAt || 0).getTime()
      const second = new Date(b.invitedAt || 0).getTime()
      return sortOrder === 'newest' ? second - first : first - second
    })

  return (
    <main className="layout-container mx-auto w-full max-w-6xl p-4 md:p-6">
      {/* Breadcrumb + heading brought in line with every other page's size
          (Activity.jsx, TaskWorkspace.jsx, Prompts.jsx, TaskArchive.jsx all
          use this same !text-2xl/sm:!text-[28px] h1) — this page's heading
          used to be a plain, unlinked eyebrow line plus a much larger
          text-3xl h1, visibly bigger than the rest of the app. */}
      <nav aria-label="Invitations breadcrumb">
        <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
          <li className="flex items-center gap-1.5">
            <a
              href="#home"
              className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              Home
            </a>
            <span aria-hidden="true">/</span>
          </li>
          <li>
            <span aria-current="page" className="font-semibold text-[var(--text-h)]">
              Invitations
            </span>
          </li>
        </ol>
      </nav>
      <h1 className="!m-0 !mt-3 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]">Invitations</h1>
      <p className="mt-1 text-xs text-[var(--text)]">
        Someone has to say yes before you're added to a project — review what you're being asked to
        join below.
      </p>

      {message && (
        <div
          role="status"
          className="mt-5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] p-4 text-sm text-[var(--accent)]"
        >
          <p>{message}</p>
          {message.startsWith('You successfully joined') && (
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#members'
              }}
              className="mt-2 inline-flex min-h-9 items-center rounded-sm py-1 font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              View project members
            </button>
          )}
        </div>
      )}

      {error && !previewInvitation && (
        <div role="alert" className="mt-5 rounded-lg border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] p-4 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      <div role="tablist" aria-label="Invitation type" className="mt-6 flex gap-4 overflow-x-auto border-b border-[var(--border)] sm:gap-6">
        {[
          { key: 'received', label: `Received (${received.length})` },
          { key: 'sent', label: `Sent (${sent.length})` },
          { key: 'history', label: `History (${history.length})` },
        ].map((tab, index, tabs) => {
          const selectTab = (nextTab) => {
            setActiveTab(nextTab.key)
            setSearch('')
            setError('')
            setMessage('')
          }
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[index] = el
              }}
              id={`invitations-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              aria-controls={`invitations-panel-${tab.key}`}
              tabIndex={activeTab === tab.key ? 0 : -1}
              disabled={busy || loadingPreview}
              onClick={() => selectTab(tab)}
              onKeyDown={(event) => {
                let nextIndex = -1
                if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
                else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length
                else if (event.key === 'Home') nextIndex = 0
                else if (event.key === 'End') nextIndex = tabs.length - 1
                if (nextIndex !== -1) {
                  event.preventDefault()
                  selectTab(tabs[nextIndex])
                  tabRefs.current[nextIndex]?.focus()
                }
              }}
              className={`border-b-2 pb-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                activeTab === tab.key
                  ? 'border-[var(--accent)] text-[var(--text-h)]'
                  : 'border-transparent text-[var(--text)]'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div
          role="tabpanel"
          id={`invitations-panel-${activeTab}`}
          aria-labelledby={`invitations-tab-${activeTab}`}
          className="min-w-0"
        >
          {activeTab === 'received' && (
            <form
              onSubmit={handleLoadInvitation}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:p-6"
            >
              <h2 className="text-2xl font-semibold text-[var(--text-h)]">Have an invitation link?</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--text)]">
                Paste the private invitation link shared by your project owner or manager. Make sure
                you are signed in with the invited email address.
              </p>

              <label htmlFor="invitation-link" className="mt-6 block text-sm font-semibold text-[var(--text-h)]">
                Invitation link
              </label>

              <textarea
                id="invitation-link"
                value={invitationLink}
                onChange={(event) => setInvitationLink(event.target.value)}
                disabled={loadingPreview || busy || loadingReceived}
                placeholder="Paste your private invitation link here..."
                autoComplete="off"
                spellCheck={false}
                rows={4}
                className={`${inputStyle} mt-3 w-full resize-y`}
              />

              <button
                type="submit"
                disabled={loadingPreview || loadingReceived || busy || !invitationLink.trim()}
                className={`${primaryButton} mt-4`}
              >
                {loadingPreview ? 'Loading invitation...' : 'Load invitation'}
              </button>

              <p className="mt-3 text-xs text-[var(--text)]">
                Invitation links are private, single-use and expire after seven days.
              </p>
            </form>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <input
              type="search"
              aria-label="Search invitations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search invitations..."
              className={`${inputStyle} min-w-0 flex-1`}
            />

            {/* SPRINT 6 - History-only controls: which direction, and the
                date range (checklist #12). Always visible rather than
                behind a popover/expander — there's only the two, and this
                tab is already the one you came to specifically to filter. */}
            {activeTab === 'history' && (
              <>
                <select
                  aria-label="Filter by direction"
                  value={historyDirection}
                  onChange={(event) => setHistoryDirection(event.target.value)}
                  className={inputStyle}
                >
                  <option value="all">All</option>
                  <option value="received">Received</option>
                  <option value="sent">Sent</option>
                </select>

                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    aria-label="Invited after"
                    value={historyFrom}
                    onChange={(event) => setHistoryFrom(event.target.value)}
                    className={inputStyle}
                  />
                  <span className="text-xs text-[var(--text)]">to</span>
                  <input
                    type="date"
                    aria-label="Invited before"
                    value={historyTo}
                    onChange={(event) => setHistoryTo(event.target.value)}
                    className={inputStyle}
                  />
                </div>
              </>
            )}

            <select
              aria-label="Sort invitations"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              className={inputStyle}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>

          {activeTab === 'history' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {HISTORY_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyHistoryPreset(preset.key)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    activeHistoryPreset === preset.key
                      ? 'border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]'
                      : 'border-[var(--border-strong)] text-[var(--text)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'received' ? loadingReceived : activeTab === 'sent' ? loadingSent : loadingHistory) ? (
            <p className="mt-6 text-sm text-[var(--text)]">Loading invitations...</p>
          ) : (activeTab === 'received' ? receivedError : activeTab === 'sent' ? sentError : historyError) ? (
            <div role="alert" className="mt-6 rounded-lg border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] p-4 text-sm text-[var(--danger)]">
              {activeTab === 'received' ? receivedError : activeTab === 'sent' ? sentError : historyError}
            </div>
          ) : visibleInvitations.length === 0 ? (
            <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-12 text-center">
              <p className="font-medium text-[var(--text-h)]">
                {searchTerm
                  ? 'No matching invitations'
                  : activeTab === 'received'
                    ? 'No received invitations'
                    : activeTab === 'sent'
                      ? 'No sent invitations'
                      : 'No invitation history yet'}
              </p>
              <p className="mt-2 text-sm text-[var(--text)]">
                {searchTerm
                  ? 'Try a different search.'
                  : activeTab === 'received'
                    ? 'Pending invitations for your account will appear here automatically.'
                    : activeTab === 'sent'
                      ? 'Invitations sent from projects you are authorised to manage will appear here.'
                      : 'Invitations that have been accepted, declined, cancelled or expired will show up here once there are some.'}
              </p>
            </div>
          ) : activeTab === 'history' ? (
            <div className="mt-6 flex flex-col gap-3">
              {visibleInvitations.map((entry) => (
                <HistoryInvitationRow key={entry.id} entry={entry} onOpen={setHistoryDetail} />
              ))}
            </div>
          ) : activeTab === 'received' ? (
            <div className="mt-6 flex flex-col gap-3">
              {visibleInvitations.map((invitation) => (
                <InvitationCard
                  key={invitation.id}
                  invitation={invitation}
                  busy={busy || loadingPreview}
                  onPreview={(item) => {
                    setError('')
                    setPreviewInvitation(item)
                  }}
                  onAccept={handleAccept}
                  onDecline={handleDecline}
                />
              ))}
            </div>
          ) : (
            <div className="mt-6 flex flex-col gap-3">
              {visibleInvitations.map((invitation) => {
                const key = invitation.id || `${invitation.projectId}:${invitation.email}`
                return (
                  <SentInvitationRow
                    key={key}
                    invitation={invitation}
                    onCancel={handleCancelSent}
                    busy={sentBusyKey === key}
                  />
                )
              })}
            </div>
          )}
        </div>

        <aside aria-label="Invitations summary" className="flex flex-col gap-4">
          <div
            className="rounded-xl p-5 text-white"
            style={{
              background: 'var(--hero-card-bg)',
            }}
          >
            <span
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ background: 'rgba(255, 241, 220, 0.14)' }}
            >
              <FolderIcon color="#fff" />
            </span>

            <h2 className="mt-3 text-base font-semibold">Your invitations</h2>
            <p className="mt-2 text-sm leading-6 opacity-80">
              Joining a project gives you access to its workspace according to your assigned role.
            </p>

            <div className="mt-5 space-y-4 border-t border-white/20 pt-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="opacity-80">Received invitations</span>
                <strong>{received.length}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="opacity-80">Pending sent invitations</span>
                <strong>{loadingSent || sentError ? '—' : pendingSent}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="opacity-80">Expired sent invitations</span>
                <strong>{loadingSent || sentError ? '—' : expiredSent}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="opacity-80">History entries</span>
                <strong>{loadingHistory || historyError ? '—' : history.length}</strong>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-bg)] p-5">
            <h2 className="text-sm font-semibold text-[var(--text-h)]">You're in control</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--text)]">
              Nobody is added to a project without accepting an invitation first. Review the project
              and assigned role before joining.
            </p>
          </div>
        </aside>
      </div>

      {previewInvitation && (
        <PreviewProjectModal
          invitation={previewInvitation}
          busy={busy}
          error={error}
          onClose={() => {
            if (!busy) {
              setPreviewInvitation(null)
              setError('')
            }
          }}
          onAccept={handleAccept}
          onDecline={handleDecline}
        />
      )}

      {historyDetail && (
        <HistoryDetailModal entry={historyDetail} onClose={() => setHistoryDetail(null)} />
      )}
    </main>
  )
}

export default Invitations