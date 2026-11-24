// client/src/pages/Invitations.jsx
// SPRINT 3 - Secure project invitation management.
//
// Two tabs:
//   Received - invitations sent to the signed-in user's email.
//              They load automatically from the backend, and a
//              private link can also be pasted to load one.
//   Sent     - invitations sent from projects the user manages.
//
// Accepting or declining works two ways:
//   - From the inbox: sends { source: 'inbox' } and the backend
//     matches the invitation using the signed-in email address.
//   - From a pasted link: sends the private token.
//
// Tokens only live in memory (a ref), never in browser storage.
// The backend decides if an invitation is really valid.

import { useEffect, useRef, useState } from 'react'
import { authHeaders } from '../api/auth'

// Backend address. Falls back to localhost for local development.
const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5000'
).replace(/\/$/, '')

// Shared button and input styles (these use the theme variables so
// they work in light and dark mode)
const primaryButton =
  'rounded-lg bg-[#00684A] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

const secondaryButton =
  'rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2.5 text-sm font-medium text-[var(--text-h)] hover:bg-[var(--code-bg)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

const inputStyle =
  'rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-3 text-sm text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]'

// SPRINT 3 - Show dates the same way everywhere (UK format).
function formatDate(value) {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Not available'
  }

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// Make role text look right, e.g. "senior developer" -> "Senior Developer"
function displayRole(role) {
  if (!role) return 'Not available'

  // "ui designer" would become "Ui Designer", so it needs a special case
  if (role.toLowerCase() === 'ui designer') {
    return 'UI Designer'
  }

  return role.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

// SPRINT 3 - Authenticated API request. Returns result.data or
// throws an error with the message from the backend.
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

// SPRINT 3 - Check the invitation link format and pull out the
// project id and token. The backend checks the token itself.
function parseInvitationLink(value) {
  try {
    const url = new URL(value.trim())

    // Support the existing query-string invitation format
    // and future fragment-based invitation links.
    const fragment = url.hash.includes('?')
      ? new URLSearchParams(url.hash.split('?')[1])
      : new URLSearchParams()

    const projectId =
      url.searchParams.get('inviteProject') ||
      fragment.get('inviteProject')

    const token =
      url.searchParams.get('inviteToken') ||
      fragment.get('inviteToken')

    // Project id = 24 hex characters, token = 64 hex characters
    if (
      !projectId ||
      !token ||
      !/^[a-f0-9]{24}$/i.test(projectId) ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      return null
    }

    return { projectId, token }
  } catch {
    return null
  }
}

// Folder icon used on the cards and in the preview popup
function FolderIcon({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  )
}

// Red badge for expired invitations, amber for pending ones
function StatusBadge({ status }) {
  const expired = status === 'expired'

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        expired
          ? 'bg-red-50 text-red-700'
          : 'bg-amber-50 text-amber-700'
      }`}
    >
      {expired ? 'Expired' : 'Pending'}
    </span>
  )
}

// SPRINT 3 - Popup that previews the project before joining.
// It's only filled in after the backend has validated the
// inbox or private invitation.
function PreviewProjectModal({
  invitation,
  busy,
  error,
  onClose,
  onAccept,
  onDecline,
}) {
  const closeRef = useRef(null)

  // Focus the close button when the popup opens and let Escape
  // close it (unless a request is running)
  useEffect(() => {
    closeRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !busy) {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [busy, onClose])

  // Rows shown in the details list
  const details = [
    [
      'Added by',
      invitation.inviterName || invitation.invitedBy || 'Project team',
    ],
    ['Their role', displayRole(invitation.inviterRole)],
    ['Your role if you accept', displayRole(invitation.role)],
    [
      'Team size',
      `${invitation.memberCount ?? invitation.teamSize ?? 0} member(s)`,
    ],
    ['Invited', formatDate(invitation.invitedAt)],
    ['Expires', formatDate(invitation.expiresAt)],
  ]

  return (
    // Dark background behind the popup
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="invitation-preview-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-6 shadow-xl"
      >
        {/* Status badge and close button */}
        <div className="flex items-center justify-between">
          <StatusBadge status={invitation.status} />

          <button
            ref={closeRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close project preview"
            className="rounded-md px-3 py-1 text-xl text-[var(--text)] hover:bg-[var(--code-bg)]"
          >
            ×
          </button>
        </div>

        {/* Project icon, name and description */}
        <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-bg)] text-[var(--accent)]">
          <FolderIcon size={25} />
        </div>

        <h2
          id="invitation-preview-title"
          className="mt-4 text-2xl font-semibold text-[var(--text-h)]"
        >
          {invitation.projectName}
        </h2>

        <p className="mt-2 text-sm leading-6 text-[var(--text)]">
          {invitation.projectDescription ||
            invitation.description ||
            'No project description available.'}
        </p>

        {/* Invitation details */}
        <dl className="mt-6 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-4">
          {details.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <dt className="text-sm text-[var(--text)]">{label}</dt>

              <dd className="text-right text-sm font-semibold text-[var(--text-h)]">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Error from accepting or declining */}
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <p className="mt-4 text-sm text-[var(--text)]">
          You will only receive the permissions associated
          with your assigned project role.
        </p>

        {/* Accept and decline */}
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
          className="mt-4 w-full text-center text-sm text-[var(--text)] hover:underline"
        >
          Cancel
        </button>
      </section>
    </div>
  )
}

// One invitation in the list: project name, role, dates and,
// for received invitations, the action buttons.
function InvitationCard({
  invitation,
  received,
  busy,
  onPreview,
  onAccept,
  onDecline,
}) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-bg)] text-[var(--accent)]">
          <FolderIcon />
        </div>

        <div className="min-w-0 flex-1">
          {/* Project name and status */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--text-h)]">
              {invitation.projectName}
            </h3>

            <StatusBadge status={invitation.status} />
          </div>

          {/* Who invited you (received) or who was invited (sent) */}
          <p className="mt-1 break-all text-sm text-[var(--text)]">
            {received
              ? `Invited by ${
                  invitation.inviterName ||
                  invitation.invitedBy ||
                  'Project team'
                }`
              : `Invited: ${invitation.email}`}
          </p>

          <p className="mt-2 text-sm font-medium text-[var(--accent)]">
            {displayRole(invitation.role)}
          </p>

          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--text)]">
            <span>Invited: {formatDate(invitation.invitedAt)}</span>
            <span>Expires: {formatDate(invitation.expiresAt)}</span>
          </div>

          {/* Buttons only appear on received invitations */}
          {received && (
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
                className="px-2 text-sm font-medium text-[var(--accent)] hover:underline"
              >
                Preview project
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

function Invitations() {
  // SPRINT 3 - Real data from the backend, not demo invitations.
  const [received, setReceived] = useState([])
  const [sent, setSent] = useState([])

  // Tabs, search and sorting
  const [activeTab, setActiveTab] = useState('received')
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')

  // Pasted link and the invitation shown in the preview popup
  const [invitationLink, setInvitationLink] = useState('')
  const [previewInvitation, setPreviewInvitation] = useState(null)

  // Loading and error state for each list
  const [loadingReceived, setLoadingReceived] = useState(true)
  const [receivedError, setReceivedError] = useState('')
  const [loadingSent, setLoadingSent] = useState(true)
  const [sentError, setSentError] = useState('')

  // Loading state for actions
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [busy, setBusy] = useState(false)

  // Messages shown at the top of the page
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // SPRINT 3 - Private tokens stay in temporary memory only.
  // Never store them in localStorage or sessionStorage.
  const invitationTokens = useRef(new Map())

  // SPRINT 3 - Load pending invitations for the signed-in user
  useEffect(() => {
    const controller = new AbortController()

    setLoadingReceived(true)
    setReceivedError('')

    invitationRequest('/api/invitations/received', {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setReceived(Array.isArray(data) ? data : [])
          invitationTokens.current.clear()
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setReceivedError(err.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingReceived(false)
      })

    return () => controller.abort()
  }, [activeTab])

  // SPRINT 3 - Load invitations sent from projects the user manages
  useEffect(() => {
    const controller = new AbortController()

    async function loadSentInvitations() {
      setLoadingSent(true)
      setSentError('')

      try {
        const data = await invitationRequest('/api/invitations/sent', {
          signal: controller.signal,
        })

        if (!controller.signal.aborted) {
          setSent(Array.isArray(data) ? data : [])
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setSentError(err.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingSent(false)
        }
      }
    }

    loadSentInvitations()

    return () => {
      controller.abort()
    }
  }, [activeTab])

  // SPRINT 3 - Load an invitation from a pasted private link
  async function handleLoadInvitation(event) {
    event.preventDefault()

    if (loadingPreview || busy || loadingReceived) return

    setMessage('')
    setError('')

    // Check the link looks right before calling the backend
    const parsed = parseInvitationLink(invitationLink)

    if (!parsed) {
      setError('Please enter a valid private invitation link.')
      return
    }

    setLoadingPreview(true)

    try {
      const invitation = await invitationRequest(
        `/api/invitations/${parsed.projectId}/preview`,
        {
          method: 'POST',
          body: JSON.stringify({ token: parsed.token }),
        }
      )

      // Keep the token in memory so Accept and Decline can use it
      invitationTokens.current.set(invitation.projectId, parsed.token)

      // Put it at the top of the list (replacing any older copy)
      setReceived((current) => [
        invitation,
        ...current.filter(
          (item) => item.projectId !== invitation.projectId
        ),
      ])

      setInvitationLink('')
      setPreviewInvitation(invitation)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingPreview(false)
    }
  }

  // SPRINT 3 - Accept an invitation. The backend creates the
  // membership, not the frontend.
  async function handleAccept(invitation) {
    if (busy || loadingPreview) return

    setError('')
    setMessage('')

    // A token exists if it came from a pasted link.
    // Otherwise it's an inbox invitation.
    const token = invitationTokens.current.get(invitation.projectId)

    setBusy(true)

    try {
      const data = await invitationRequest(
        `/api/projects/${invitation.projectId}/accept-invitation`,
        {
          method: 'POST',
          body: JSON.stringify(token ? { token } : { source: 'inbox' }),
        }
      )

      // The invitation is used up, so forget the token
      invitationTokens.current.delete(invitation.projectId)

      // Remove it from the received list
      setReceived((current) =>
        current.filter(
          (item) => item.projectId !== invitation.projectId
        )
      )

      setPreviewInvitation(null)

      // Make the newly joined project the active one
      localStorage.setItem(
        'activeProjectId',
        data.projectId || invitation.projectId
      )

      localStorage.setItem(
        'activeProjectName',
        data.projectName || invitation.projectName
      )

      // Tell the rest of the app to reload with the new membership
      window.dispatchEvent(new Event('projectschange'))
      window.dispatchEvent(new Event('activeprojectchange'))

      setMessage(
        `You successfully joined ${invitation.projectName} as ${displayRole(
          data.role || invitation.role
        )}.`
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // SPRINT 3 - Decline an invitation
  async function handleDecline(invitation) {
    if (busy || loadingPreview) return

    setError('')
    setMessage('')

    // Same idea as accepting: token for links, inbox otherwise
    const token = invitationTokens.current.get(invitation.projectId)

    setBusy(true)

    try {
      await invitationRequest(
        `/api/invitations/${invitation.projectId}/decline`,
        {
          method: 'POST',
          body: JSON.stringify(token ? { token } : { source: 'inbox' }),
        }
      )

      invitationTokens.current.delete(invitation.projectId)

      setReceived((current) =>
        current.filter(
          (item) => item.projectId !== invitation.projectId
        )
      )

      setPreviewInvitation(null)

      setMessage(
        `You declined the invitation to ${invitation.projectName}.`
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Counts for the summary box
  const pendingSent = sent.filter((item) => item.status === 'pending').length
  const expiredSent = sent.filter((item) => item.status === 'expired').length

  // Show whichever tab is selected
  const currentInvitations = activeTab === 'received' ? received : sent

  // Search by project, recipient or role, then sort by date
  const searchTerm = search.trim().toLowerCase()

  const visibleInvitations = currentInvitations
    .filter((invitation) =>
      [invitation.projectName, invitation.email, invitation.role].some(
        (value) => String(value || '').toLowerCase().includes(searchTerm)
      )
    )
    .sort((a, b) => {
      const first = new Date(a.invitedAt || 0).getTime()
      const second = new Date(b.invitedAt || 0).getTime()

      return sortOrder === 'newest' ? second - first : first - second
    })

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-8 md:px-8">
      {/* Page heading */}
      <p className="text-sm font-medium text-[var(--text)]">Invitations</p>

      <h1 className="mt-3 text-3xl font-semibold text-[var(--text-h)]">
        Invitations
      </h1>

      <p className="mt-2 text-[var(--text)]">
        Someone has to say yes before you're added to a
        project — review what you're being asked to join below.
      </p>

      {/* Green message after accepting or declining */}
      {message && (
        <div
          role="status"
          className="mt-5 rounded-lg border border-green-300 bg-green-50 p-4 text-sm text-green-800"
        >
          <p>{message}</p>

          {message.startsWith('You successfully joined') && (
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#members'
              }}
              className="mt-2 font-semibold underline"
            >
              View project members
            </button>
          )}
        </div>
      )}

      {/* Page-level error (hidden while the preview popup shows its own) */}
      {error && !previewInvitation && (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-red-300 p-4 text-sm text-red-600"
        >
          {error}
        </div>
      )}

      {/* Received and Sent tabs */}
      <div
        role="tablist"
        aria-label="Invitation type"
        className="mt-6 flex gap-6 border-b border-[var(--border)]"
      >
        {[
          { key: 'received', label: `Received (${received.length})` },
          { key: 'sent', label: `Sent (${sent.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            disabled={busy || loadingPreview}
            onClick={() => {
              setActiveTab(tab.key)
              setSearch('')
              setError('')
              setMessage('')
            }}
            className={`border-b-2 pb-3 text-sm font-semibold ${
              activeTab === tab.key
                ? 'border-[var(--accent)] text-[var(--text-h)]'
                : 'border-transparent text-[var(--text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          {/* SPRINT 3 - Pasting a private link is optional now,
              because inbox invitations load automatically */}
          {activeTab === 'received' && (
            <form
              onSubmit={handleLoadInvitation}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6"
            >
              <h2 className="text-2xl font-semibold text-[var(--text-h)]">
                Have an invitation link?
              </h2>

              <p className="mt-2 text-sm leading-6 text-[var(--text)]">
                Paste the private invitation link shared by your
                project owner or manager. Make sure you are
                signed in with the invited email address.
              </p>

              <label
                htmlFor="invitation-link"
                className="mt-6 block text-sm font-semibold text-[var(--text-h)]"
              >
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
                disabled={
                  loadingPreview ||
                  loadingReceived ||
                  busy ||
                  !invitationLink.trim()
                }
                className={`${primaryButton} mt-4`}
              >
                {loadingPreview ? 'Loading invitation...' : 'Load invitation'}
              </button>

              <p className="mt-3 text-xs text-[var(--text)]">
                Invitation links are private, single-use and
                expire after seven days.
              </p>
            </form>
          )}

          {/* Search and sort */}
          <div className="mt-6 flex flex-wrap gap-3">
            <input
              type="search"
              aria-label="Search invitations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search invitations..."
              className={`${inputStyle} min-w-0 flex-1`}
            />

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

          {/* The list: loading, error, empty or the invitation cards */}
          {(activeTab === 'received' ? loadingReceived : loadingSent) ? (
            <p className="mt-6 text-sm text-[var(--text)]">
              Loading invitations...
            </p>
          ) : (activeTab === 'received' ? receivedError : sentError) ? (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-red-300 p-4 text-sm text-red-600"
            >
              {activeTab === 'received' ? receivedError : sentError}
            </div>
          ) : visibleInvitations.length === 0 ? (
            <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-12 text-center">
              <p className="font-medium text-[var(--text-h)]">
                {searchTerm
                  ? 'No matching invitations'
                  : activeTab === 'received'
                    ? 'No received invitations'
                    : 'No sent invitations'}
              </p>

              <p className="mt-2 text-sm text-[var(--text)]">
                {searchTerm
                  ? 'Try a different search.'
                  : activeTab === 'received'
                    ? 'Pending invitations for your account will appear here automatically.'
                    : 'Invitations sent from projects you are authorised to manage will appear here.'}
              </p>
            </div>
          ) : (
            <div className="mt-6 flex flex-col gap-3">
              {visibleInvitations.map((invitation) => (
                <InvitationCard
                  key={invitation.id}
                  invitation={invitation}
                  received={activeTab === 'received'}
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
          )}
        </div>

        {/* Summary column on the right */}
        <aside
          aria-label="Invitations summary"
          className="flex flex-col gap-4"
        >
          <div
            className="rounded-xl p-5 text-white"
            style={{
              background:
                'linear-gradient(160deg, #04140F 0%, #0B2B22 55%, #00684A 100%)',
            }}
          >
            <span
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ background: 'rgba(0,237,100,0.18)' }}
            >
              <FolderIcon />
            </span>

            <h2 className="mt-3 text-base font-semibold">
              Your invitations
            </h2>

            <p className="mt-2 text-sm leading-6 opacity-80">
              Joining a project gives you access to its
              workspace according to your assigned role.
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
            </div>
          </div>

          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-bg)] p-5">
            <h2 className="text-sm font-semibold text-[var(--text-h)]">
              You're in control
            </h2>

            <p className="mt-2 text-sm leading-6 text-[var(--text)]">
              Nobody is added to a project without accepting
              an invitation first. Review the project and
              assigned role before joining.
            </p>
          </div>
        </aside>
      </div>

      {/* Preview popup */}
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
    </main>
  )
}

// SPRINT 3 - Required by the existing App.jsx import.
export default Invitations