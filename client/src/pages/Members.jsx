
import { useState } from 'react'
import MembersTable from '../components/MembersTable'
import InviteMemberModal from '../components/InviteMemberModal'
import MemberProfile from './MemberProfile'
import '../styles/Members.css'

// Temporary members until the backend is connected
const initialMembers = [
  {
    id: 1,
    name: 'Aiysha',
    username: 'aiysha01',
    email: 'aiysha@example.com',
    role: 'Owner',
    joined: '12 Nov 2026',
    activity: 'Today',
  },
  {
    id: 2,
    name: 'Amirah',
    username: 'amirah02',
    email: 'amirah@example.com',
    role: 'Developer',
    joined: '13 Nov 2026',
    activity: 'Yesterday',
  },
  {
    id: 3,
    name: 'Seerat',
    username: 'seerat03',
    email: 'seerat@example.com',
    role: 'Developer',
    joined: '14 Nov 2026',
    activity: 'Not available',
  },
  {
    id: 4,
    name: 'Fatimah',
    username: 'fatimah04',
    email: 'fatimah@example.com',
    role: 'Observer',
    joined: '15 Nov 2026',
    activity: 'Not available',
  },
]

// Temporary project details
const projectName = 'Website Redesign'
const currentUserRole = 'Owner'
const assignableRoles = ['Developer', 'Observer']

function Members() {
  const [members, setMembers] = useState(initialMembers)
  const [searchTerm, setSearchTerm] = useState('')
  const [message, setMessage] = useState('')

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
        tasks={[]}
        onBack={() => setSelectedMemberId(null)}
      />
    )
  }

  return (
    <main className="members-page">
      <div className="members-container">
        {/* Page header */}
        <div className="members-header">
          <div className="members-header-text">
            {/* Breadcrumb */}
            <nav
              className="members-breadcrumb"
              aria-label="Breadcrumb"
            >
              <span>Projects</span>
              <span className="members-breadcrumb-divider">/</span>
              <span>{projectName}</span>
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
    </main>
  )
}

export default Members
