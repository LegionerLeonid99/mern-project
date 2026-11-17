
import { useCallback, useEffect, useState } from 'react'
import { authHeaders } from '../api/auth'
import MembersTable from '../components/MembersTable'
import InviteMemberModal from '../components/InviteMemberModal'
import MemberProfile from './MemberProfile'
import '../styles/Members.css'

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '')

const initialMembers = [
  {
    id: 'c24059454@cardiff.ac.uk',
    name: 'Daniil Osadcenco',
    username: 'c24059454',
    email: 'c24059454@cardiff.ac.uk',
    role: 'Owner',
    joined: '10 Nov 2026',
    activity: 'Today',
  },
  {
    id: 'asifa4@cardiff.ac.uk',
    name: 'Aiysha Asif',
    username: 'asifa4',
    email: 'asifa4@cardiff.ac.uk',
    role: 'Developer',
    joined: '10 Nov 2026',
    activity: 'Today',
  },
  {
    id: 'jaruseviciusg@cardiff.ac.uk',
    name: 'Gustas Jarusevicius',
    username: 'jaruseviciusg',
    email: 'jaruseviciusg@cardiff.ac.uk',
    role: 'Developer',
    joined: '11 Nov 2026',
    activity: 'Today',
  },
  {
    id: 'wongf6@cardiff.ac.uk',
    name: 'Fontaine Wong',
    username: 'wongf6',
    email: 'wongf6@cardiff.ac.uk',
    role: 'Developer',
    joined: '11 Nov 2026',
    activity: 'Yesterday',
  },
  {
    id: 'kokil@cardiff.ac.uk',
    name: 'Laurat Koki',
    username: 'kokil',
    email: 'kokil@cardiff.ac.uk',
    role: 'Developer',
    joined: '12 Nov 2026',
    activity: 'Yesterday',
  },
  {
    id: 'meredithr@cardiff.ac.uk',
    name: 'Rhys Meredith',
    username: 'meredithr',
    email: 'meredithr@cardiff.ac.uk',
    role: 'Developer',
    joined: '13 Nov 2026',
    activity: '2 days ago',
  },
  {
    id: 'bowenc@cardiff.ac.uk',
    name: 'Carys Bowen',
    username: 'bowenc',
    email: 'bowenc@cardiff.ac.uk',
    role: 'Observer',
    joined: '14 Nov 2026',
    activity: '3 days ago',
  },
  {
    id: 'pritchardd@cardiff.ac.uk',
    name: 'Dylan Pritchard',
    username: 'pritchardd',
    email: 'pritchardd@cardiff.ac.uk',
    role: 'Observer',
    joined: '15 Nov 2026',
    activity: '4 days ago',
  },
]

const fallbackMemberTasks = [
  {
    id: 'seed-task-1',
    title: 'Verify MongoDB project sync on Kanban board',
    description: 'Confirm created projects load automatically inside the Kanban board dropdown.',
    status: 'In progress',
    assigneeId: 'c24059454@cardiff.ac.uk',
  },
  {
    id: 'seed-task-2',
    title: 'Fix closed task reload state on Tasks Done',
    description: 'Ensure completed items remain closed after switching routes or refreshing.',
    status: 'In review',
    assigneeId: 'asifa4@cardiff.ac.uk',
  },
  {
    id: 'seed-task-3',
    title: 'Add team members role badge contrast check',
    description: 'Verify Owner, Developer, and Observer badges meet WCAG 2.2 AA contrast.',
    status: 'Completed',
    assigneeId: 'wongf6@cardiff.ac.uk',
  },
]

const currentUserRole = 'Owner'
const assignableRoles = ['Developer', 'Observer']

function mapMemberStatus(status) {
  if (status === 'done') return 'Completed'
  if (status === 'review') return 'In review'
  if (status === 'in-progress') return 'In progress'
  return 'To do'
}

function Members() {
  const [members, setMembers] = useState(initialMembers)
  const [activeProjectName, setActiveProjectName] = useState(() => {
    try {
      return localStorage.getItem('activeProjectName') || 'CM6311 Group 10 Tracker'
    } catch {
      return 'CM6311 Group 10 Tracker'
    }
  })
  const [tasks, setTasks] = useState(fallbackMemberTasks)
  const [searchTerm, setSearchTerm] = useState('')
  const [message, setMessage] = useState('')

  const loadWorkspaceMembers = useCallback(async (signal) => {
    try {
      const [projectsRes, tasksRes] = await Promise.all([
        fetch(`${API_BASE}/api/projects`, { headers: authHeaders(), signal }),
        fetch(`${API_BASE}/api/tasks`, { headers: authHeaders(), signal }),
      ])

      const knownByEmail = new Map(initialMembers.map((m) => [m.email.toLowerCase(), m]))
      let currentMembers = initialMembers

      if (projectsRes.ok) {
        const projJson = await projectsRes.json()
        if (projJson.ok && Array.isArray(projJson.data) && projJson.data.length > 0) {
          let storedId = ''
          try {
            storedId = localStorage.getItem('activeProjectId') || ''
          } catch {
            storedId = ''
          }
          const activeProject =
            projJson.data.find((p) => p.id === storedId) || projJson.data[0]
          setActiveProjectName(activeProject.name)

          if (Array.isArray(activeProject.members) && activeProject.members.length > 0) {
            const mapped = activeProject.members.map((m) => {
              const email = String(m.email || '').toLowerCase()
              const known = knownByEmail.get(email)
              return {
                id: email || m.name,
                name: m.name || known?.name || email,
                username: known?.username || email.split('@')[0] || 'member',
                email: m.email,
                role: m.role === 'owner' ? 'Owner' : known?.role || 'Developer',
                joined:
                  known?.joined ||
                  new Date(activeProject.createdAt || Date.now()).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                activity: known?.activity || 'Today',
              }
            })
            const seenEmails = new Set(mapped.map((m) => m.email.toLowerCase()))
            currentMembers = [
              ...mapped,
              ...initialMembers.filter((m) => !seenEmails.has(m.email.toLowerCase())),
            ]
            setMembers(currentMembers)
          }
        }
      }

      if (tasksRes.ok) {
        const taskJson = await tasksRes.json()
        const apiTasks = taskJson?.ok && Array.isArray(taskJson.data?.tasks) ? taskJson.data.tasks : []
        if (apiTasks.length > 0) {
          const findAssigneeMemberId = (rawAssignee) => {
            if (!rawAssignee) return null
            const key = String(rawAssignee).trim().toLowerCase()
            const matched = currentMembers.find(
              (m) =>
                String(m.id).toLowerCase() === key ||
                m.email.toLowerCase() === key ||
                m.name.toLowerCase() === key
            )
            return matched ? matched.id : rawAssignee
          }

          setTasks(
            apiTasks.map((t) => ({
              id: String(t._id || t.id),
              title: t.title,
              description: t.description || '',
              status: mapMemberStatus(t.status),
              assigneeId: findAssigneeMemberId(t.assigneeUserId),
            }))
          )
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        // retain populated initial members and fallback tasks when offline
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
    window.addEventListener('taskschange', onRefresh)
    return () => {
      controller.abort()
      window.removeEventListener('activeprojectchange', onRefresh)
      window.removeEventListener('projectschange', onRefresh)
      window.removeEventListener('taskschange', onRefresh)
    }
  }, [loadWorkspaceMembers])

  // Invite member
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [invitedEmails, setInvitedEmails] = useState([])

  // Change member role
  const [memberToEdit, setMemberToEdit] = useState(null)
  const [newRole, setNewRole] = useState('Developer')

  // Remove member
  const [memberToRemove, setMemberToRemove] = useState(null)

  // Selected member profile
  const [selectedMemberId, setSelectedMemberId] = useState(null)

  const canManageMembers = currentUserRole === 'Owner'

  const selectedMember = members.find(
    (member) => member.id === selectedMemberId
  )

  function canManageMember(member) {
    return canManageMembers && member.role !== 'Owner'
  }

  // Filter members by name, username or email
  const search = searchTerm.trim().toLowerCase()

  const filteredMembers = members.filter((member) => {
    return (
      member.name.toLowerCase().includes(search) ||
      member.username.toLowerCase().includes(search) ||
      member.email.toLowerCase().includes(search)
    )
  })

  function handleViewProfile(member) {
    setSelectedMemberId(member.id)
  }

  // Open invite modal
  function openInviteModal() {
    if (!canManageMembers) return

    setInviteError('')
    setMessage('')
    setIsInviteOpen(true)
  }

  // Record a demo invitation
  function handleInvite(invitation) {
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

    const alreadyMember = members.some(
      (member) => member.email.toLowerCase() === email
    )

    const alreadyInvited = invitedEmails.includes(email)

    if (alreadyMember || alreadyInvited) {
      setInviteError(
        'This email is already a project member or has been invited.'
      )
      return
    }

    setInvitedEmails((previous) => [...previous, email])
    setInviteError('')
    setIsInviteOpen(false)

    setMessage(
      `Demo invitation recorded for ${email}. No email was sent.`
    )
  }

  // Open change role modal
  function openChangeRole(member) {
    if (!canManageMember(member)) return

    setMemberToEdit(member)
    setNewRole(member.role)
    setMessage('')
  }

  // Save a member's new role
  function saveRoleChange() {
    if (!memberToEdit) return

    const latestMember = members.find(
      (member) => member.id === memberToEdit.id
    )

    if (!latestMember || !canManageMember(latestMember)) return
    if (!assignableRoles.includes(newRole)) return

    setMembers((previous) =>
      previous.map((member) =>
        member.id === latestMember.id
          ? { ...member, role: newRole }
          : member
      )
    )

    setMessage(
      `${latestMember.name}'s role was changed to ${newRole}.`
    )

    setMemberToEdit(null)
  }

  // Open remove confirmation
  function openRemoveConfirmation(member) {
    if (!canManageMember(member)) return

    setMemberToRemove(member)
    setMessage('')
  }

  // Remove a member from the demo project
  function confirmRemoveMember() {
    if (!memberToRemove) return

    const latestMember = members.find(
      (member) => member.id === memberToRemove.id
    )

    if (!latestMember || !canManageMember(latestMember)) return

    setMembers((previous) =>
      previous.filter((member) => member.id !== latestMember.id)
    )

    setMessage(
      `${latestMember.name} was removed from the demo project members list.`
    )

    setMemberToRemove(null)
  }

  // Display the selected member's profile
  if (selectedMember) {
    return (
      <MemberProfile
        member={selectedMember}
        tasks={tasks}
        projectName={activeProjectName}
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
              <a href="#projects" className="hover:underline">Projects</a>
              <span className="members-breadcrumb-divider">/</span>
              <span>{activeProjectName}</span>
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
                disabled={newRole === memberToEdit.role}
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
