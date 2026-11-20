
import { useCallback, useEffect, useState } from 'react'
import { authHeaders, getSession } from '../api/auth'
import MembersTable from '../components/members/MembersTable'
import InviteMemberModal from '../components/members/InviteMemberModal'
import MemberProfile from './MemberProfile'
import '../styles/Members.css'

// Use the same selected project ID saved by Projects.jsx.
const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5001'
).replace(/\/$/, '')

const assignableRoles = [
  'Member',
  'Developer',
  'Observer',
  'Designer',
  'Senior Developer',
  'Junior Developer',
  'UI Designer',
  'Tester',
  'Project Manager',
]

function displayRole(role) {
  if (!role) return 'Member'
  return role.toLowerCase() === 'ui designer'
    ? 'UI Designer'
    : role.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatMember(member) {
  return {
    ...member,
    id: member.id || member.email,
    username: member.username || '',
    role: displayRole(member.role),
    joined: formatDate(member.joinedAt),
    activity: formatDate(member.lastActivityAt),
  }
}

async function membersRequestRaw(projectId, path = '', options = {}) {
  const response = await fetch(
    `${API_URL}/api/projects/${encodeURIComponent(projectId)}/members${path}`,
    {
      ...options,
      headers: authHeaders({ 'Content-Type': 'application/json', ...options.headers }),
    }
  )
  const result = await response.json()
  if (!response.ok || !result.ok) {
    throw new Error(result.error || 'The Members request failed.')
  }
  return result
}

async function membersRequest(projectId, path = '', options = {}) {
  const result = await membersRequestRaw(projectId, path, options)
  return result.data
}

function readStoredProjectId() {
  try {
    return localStorage.getItem('activeProjectId') || ''
  } catch {
    return ''
  }
}

function Members() {
  const [projectId, setProjectId] = useState(readStoredProjectId)
  const [members, setMembers] = useState([])
  const [projectName, setProjectName] = useState(() => {
    try {
      return localStorage.getItem('activeProjectName') || 'Selected project'
    } catch {
      return 'Selected project'
    }
  })
  const [currentUserRole, setCurrentUserRole] = useState('Member')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [message, setMessage] = useState('')

  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [invitedEmails, setInvitedEmails] = useState([])

  const [memberToEdit, setMemberToEdit] = useState(null)
  const [newRole, setNewRole] = useState('Developer')
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [selectedMemberId, setSelectedMemberId] = useState(null)
  const [profileTasks, setProfileTasks] = useState([])
  const [profileTasksWarning, setProfileTasksWarning] = useState('')

  const loadWorkspaceMembers = useCallback(async (signal) => {
    try {
      const projRes = await fetch(`${API_URL}/api/projects`, {
        headers: authHeaders(),
        signal,
      })
      const projectResponse = await projRes.json()
      if (signal?.aborted) return

      const projectsList =
        projRes.ok && projectResponse.ok && Array.isArray(projectResponse.data)
          ? projectResponse.data
          : []

      const storedId = readStoredProjectId()
      const activeProject =
        projectsList.find((item) => item.id === storedId) || projectsList[0] || null

      const resolvedId = activeProject ? activeProject.id : storedId
      if (!resolvedId) {
        setMembers([])
        setMessage('Please create or open a project from the Projects page first.')
        return
      }

      if (activeProject && activeProject.id !== storedId) {
        try {
          localStorage.setItem('activeProjectId', activeProject.id)
          localStorage.setItem('activeProjectName', activeProject.name)
        } catch {
          // ignore storage errors
        }
      }

      setProjectId(resolvedId)
      if (activeProject) {
        setProjectName(activeProject.name)
      }

      const loadedMembers = await membersRequest(resolvedId, '', { signal })
      if (signal?.aborted) return

      setMembers(loadedMembers.map(formatMember))
      setMessage('')

      const actorEmail = (getSession()?.user?.email || 'demo@example.com').toLowerCase()
      const currentFromMembers = loadedMembers.find(
        (member) => member.email?.toLowerCase() === actorEmail
      )
      const currentFromProject = activeProject?.members?.find(
        (member) => member.email?.toLowerCase() === actorEmail
      )
      setCurrentUserRole(
        displayRole(currentFromMembers?.role || currentFromProject?.role || 'member')
      )
    } catch (error) {
      if (error.name !== 'AbortError' && !signal?.aborted) {
        setMessage(error.message)
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => {
      if (!controller.signal.aborted) loadWorkspaceMembers(controller.signal)
    })
    const onRefresh = () => loadWorkspaceMembers()
    window.addEventListener('activeprojectchange', onRefresh)
    window.addEventListener('projectschange', onRefresh)
    window.addEventListener('storage', onRefresh)
    return () => {
      controller.abort()
      window.removeEventListener('activeprojectchange', onRefresh)
      window.removeEventListener('projectschange', onRefresh)
      window.removeEventListener('storage', onRefresh)
    }
  }, [loadWorkspaceMembers])

  const canManageMembers = currentUserRole === 'Owner'
  const selectedMember = members.find((member) => member.id === selectedMemberId)

  function canManageMember(member) {
    return canManageMembers && member.role !== 'Owner'
  }

  const search = searchTerm.trim().toLowerCase()
  const filteredMembers = members.filter((member) =>
    member.name.toLowerCase().includes(search) ||
    member.username.toLowerCase().includes(search) ||
    member.email.toLowerCase().includes(search)
  )

  async function handleViewProfile(member) {
    setSelectedMemberId(member.id)
    setProfileTasks([])
    setProfileTasksWarning('')
    try {
      const result = await membersRequestRaw(
        projectId,
        `/${encodeURIComponent(member.id)}/tasks`
      )
      setProfileTasks(Array.isArray(result.data) ? result.data : [])
      setProfileTasksWarning(result.meta?.warning || '')
    } catch (error) {
      setMessage(error.message)
    }
  }

  function openInviteModal() {
    if (!canManageMembers) return
    setInviteError('')
    setMessage('')
    setIsInviteOpen(true)
  }

  async function handleInvite(invitation) {
    const email = invitation.email.trim().toLowerCase()
    if (!canManageMembers) {
      setInviteError('You do not have permission to invite members.')
      return
    }
    if (!email) {
      setInviteError('Please enter an email address.')
      return
    }
    if (!assignableRoles.includes(invitation.role)) {
      setInviteError('You cannot assign this role.')
      return
    }
    if (members.some((member) => member.email === email) || invitedEmails.includes(email)) {
      setInviteError('This email is already a project member or has been invited.')
      return
    }
    setSaving(true)
    try {
      await membersRequest(projectId, '/invite', {
        method: 'POST',
        body: JSON.stringify({ email, role: invitation.role.toLowerCase() }),
      })
      setInvitedEmails((previous) => [...previous, email])
      setInviteError('')
      setIsInviteOpen(false)
      setMessage(`Invitation saved for ${email}. No email was sent.`)
    } catch (error) {
      setInviteError(error.message)
    } finally {
      setSaving(false)
    }
  }

  function openChangeRole(member) {
    if (!canManageMember(member)) return
    setMemberToEdit(member)
    setNewRole(member.role)
    setMessage('')
  }

  async function saveRoleChange() {
    if (!memberToEdit || saving || !assignableRoles.includes(newRole)) return
    setSaving(true)
    try {
      const updated = await membersRequest(
        projectId,
        `/${encodeURIComponent(memberToEdit.id)}`,
        { method: 'PATCH', body: JSON.stringify({ role: newRole.toLowerCase() }) }
      )
      setMembers((previous) => previous.map((member) =>
        member.id === memberToEdit.id ? formatMember(updated) : member
      ))
      setMessage(`${memberToEdit.name}'s role was changed to ${newRole}.`)
      setMemberToEdit(null)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setSaving(false)
    }
  }

  function openRemoveConfirmation(member) {
    if (!canManageMember(member)) return
    setMemberToRemove(member)
    setMessage('')
  }

  async function confirmRemoveMember() {
    if (!memberToRemove || saving) return
    setSaving(true)
    try {
      await membersRequest(
        projectId,
        `/${encodeURIComponent(memberToRemove.id)}`,
        { method: 'DELETE' }
      )
      setMembers((previous) => previous.filter((member) => member.id !== memberToRemove.id))
      setMessage(`${memberToRemove.name} was removed from the project.`)
      setMemberToRemove(null)
    } catch (error) {
      setMemberToRemove(null)
      setMessage(error.message)
    } finally {
      setSaving(false)
    }
  }

  // Display the selected member's profile
  if (selectedMember) {
    return (
      <MemberProfile
        member={selectedMember}
        tasks={profileTasks}
        projectName={projectName}
        tasksWarning={profileTasksWarning}
        onBack={() => setSelectedMemberId(null)}
      />
    )
  }

  return (
    <div className="members-page">
      <div className="members-container">
        {/* Page header */}
        <div className="members-header">
          <div className="members-header-text">
            {/* Breadcrumb */}
            <nav
              className="members-breadcrumb"
              aria-label="Breadcrumb"
            >
              <a href="#projects" style={{ color: 'inherit', textDecoration: 'none' }}>
                Projects
              </a>
              <span className="members-breadcrumb-divider">/</span>
              <a href="#kanban" style={{ color: 'inherit', textDecoration: 'none' }}>
                {projectName}
              </a>
              <span className="members-breadcrumb-divider">/</span>
              <span
                className="members-breadcrumb-current"
                aria-current="page"
              >
                Members
              </span>
            </nav>

            {/* Page title and member count */}
            <div className="members-title-row">
              <h1 className="members-heading">Members</h1>

              <span className="members-count-badge">
                {members.length}{' '}
                {members.length === 1 ? 'member' : 'members'}
              </span>
            </div>

            <p className="members-description">
              Manage who can access this project.
            </p>
          </div>

          {/* Search and invite controls */}
          <div className="members-controls">
            <div className="members-search">
              <svg
                aria-hidden="true"
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>

              <input
                type="search"
                aria-label="Search project members"
                placeholder="Search members..."
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>

            {canManageMembers && (
              <button
                type="button"
                onClick={openInviteModal}
                className="members-invite-button"
              >
                <span aria-hidden="true">+</span>
                Invite member
              </button>
            )}
          </div>
        </div>

        {/* Feedback message */}
        {message && (
          <div role="status" className="members-feedback">
            <p>{message}</p>

            <button
              type="button"
              onClick={() => setMessage('')}
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </div>
        )}

        {loading && <p role="status">Loading members...</p>}

        {/* Members table */}
        <section
          aria-label="Project members"
          className="members-table-section"
        >
          <MembersTable
            members={filteredMembers}
            currentUserRole={currentUserRole}
            onViewProfile={handleViewProfile}
            onChangeRole={openChangeRole}
            onRemoveMember={openRemoveConfirmation}
          />
        </section>
      </div>

      {/* Invite modal */}
      {isInviteOpen && (
        <InviteMemberModal
          onClose={() => {
            setIsInviteOpen(false)
            setInviteError('')
          }}
          onInvite={handleInvite}
          error={inviteError}
        />
      )}

      {/* Change role modal */}
      {memberToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-role-title"
            className="w-full max-w-sm rounded-xl bg-white p-5 text-left shadow-xl"
          >
            <h2
              id="change-role-title"
              className="!m-0 !text-lg !font-semibold !text-gray-900"
            >
              Change member role
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Choose a new role for {memberToEdit.name}.
            </p>

            <label
              htmlFor="new-member-role"
              className="mb-2 mt-4 block text-sm font-medium text-gray-700"
            >
              Project role
            </label>

            <select
              id="new-member-role"
              value={newRole}
              onChange={(event) => setNewRole(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
            >
              {assignableRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setMemberToEdit(null)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={saveRoleChange}
                disabled={saving || newRole === memberToEdit.role}
                className="rounded-lg bg-green-800 px-3 py-2 text-sm font-medium text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save changes
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Remove member modal */}
      {memberToRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-member-title"
            aria-describedby="remove-member-description"
            className="w-full max-w-sm rounded-xl bg-white p-6 text-left shadow-xl"
          >
            <h2
              id="remove-member-title"
              className="!m-0 !text-lg !font-semibold !text-gray-900"
            >
              Remove member?
            </h2>

            <p
              id="remove-member-description"
              className="mt-3 text-sm text-gray-600"
            >
              Are you sure you want to remove{' '}
              <strong>{memberToRemove.name}</strong> from this project?
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setMemberToRemove(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={confirmRemoveMember}
                disabled={saving}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Remove
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default Members
