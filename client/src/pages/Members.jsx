
import { useState } from 'react'
import MembersTable from '../components/MembersTable'
import MembersToolbar from '../components/MembersToolbar'
import InviteMemberModal from '../components/InviteMemberModal'

const initialMembers = [
  {
    id: 1,
    name: 'Alex Smith',
    username: 'alex01',
    email: 'alex@example.com',
    role: 'Owner',
    joined: '12 Nov 2026',
    activity: 'Today',
  },
  {
    id: 2,
    name: 'Jamie Taylor',
    username: 'jamie02',
    email: 'jamie@example.com',
    role: 'Admin',
    joined: '13 Nov 2026',
    activity: 'Yesterday',
  },
  {
    id: 3,
    name: 'Morgan Lee',
    username: 'morgan03',
    email: 'morgan@example.com',
    role: 'Developer',
    joined: '14 Nov 2026',
    activity: 'Not available',
  },
  {
    id: 4,
    name: 'Sam Patel',
    username: 'sam04',
    email: 'sam@example.com',
    role: 'Observer',
    joined: '15 Nov 2026',
    activity: 'Not available',
  },
]

// Demo role. Change this to test other permissions.
const currentUserRole = 'Owner'

function Members() {
  const [members, setMembers] = useState(initialMembers)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedRoles, setSelectedRoles] = useState([])
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [invitedEmails, setInvitedEmails] = useState([])
  const [message, setMessage] = useState('')

  const [memberToEdit, setMemberToEdit] = useState(null)
  const [newRole, setNewRole] = useState('Developer')
  const [memberToRemove, setMemberToRemove] = useState(null)

  const canManageMembers =
    currentUserRole === 'Owner' ||
    currentUserRole === 'Admin'

  const assignableRoles =
    currentUserRole === 'Owner'
      ? ['Admin', 'Developer', 'Observer']
      : currentUserRole === 'Admin'
        ? ['Developer', 'Observer']
        : []

  function canManageMember(member) {
    if (!canManageMembers || member.role === 'Owner') {
      return false
    }

    if (currentUserRole === 'Admin' && member.role === 'Admin') {
      return false
    }

    return true
  }

  // Search and multi-select role filtering.
  const filteredMembers = members.filter((member) => {
    const search = searchTerm.trim().toLowerCase()

    const matchesSearch =
      member.name.toLowerCase().includes(search) ||
      member.username.toLowerCase().includes(search) ||
      member.email.toLowerCase().includes(search)

    const matchesRole =
      selectedRoles.length === 0 ||
      selectedRoles.includes(member.role)

    return matchesSearch && matchesRole
  })

  function handleInvite(invitation) {
    const email = invitation.email.trim().toLowerCase()

    if (!canManageMembers) {
      setInviteError('You do not have permission to invite members.')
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

  function openInviteModal() {
    if (!canManageMembers) return

    setInviteError('')
    setMessage('')
    setIsInviteOpen(true)
  }

  function openChangeRole(member) {
    if (!canManageMember(member)) return

    setMemberToEdit(member)
    setNewRole(member.role)
  }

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

    setMessage(`${latestMember.name}'s role was changed to ${newRole}.`)
    setMemberToEdit(null)
  }

  function openRemoveConfirmation(member) {
    if (!canManageMember(member)) return

    setMemberToRemove(member)
  }

  function confirmRemoveMember() {
    if (!memberToRemove) return

    const latestMember = members.find(
      (member) => member.id === memberToRemove.id
    )

    if (!latestMember || !canManageMember(latestMember)) return

    setMembers((previous) =>
      previous.filter((member) => member.id !== latestMember.id)
    )

    setMessage(`${latestMember.name} was removed from the project.`)
    setMemberToRemove(null)
  }

  return (
    <main className="min-h-screen bg-white px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 text-left">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">
              Members
            </h1>

            <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-medium text-gray-700">
              {members.length} members
            </span>
          </div>

          <p className="mt-2 text-gray-600">
            Manage people who have access to this project.
          </p>
        </header>

        <MembersToolbar
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          selectedRoles={selectedRoles}
          onRolesChange={setSelectedRoles}
          onInviteClick={openInviteModal}
          canInvite={canManageMembers}
        />

        {message && (
          <div
            role="status"
            className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          >
            <p>{message}</p>

            <button
              type="button"
              onClick={() => setMessage('')}
              aria-label="Dismiss message"
              className="font-bold"
            >
              ✕
            </button>
          </div>
        )}

        <section aria-label="Project members">
          <MembersTable
            members={filteredMembers}
            currentUserRole={currentUserRole}
            onChangeRole={openChangeRole}
            onRemoveMember={openRemoveConfirmation}
          />
        </section>
      </div>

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
            className="w-full max-w-md rounded-xl bg-white p-6 text-left shadow-xl"
          >
            <h2
              id="change-role-title"
              className="text-xl font-bold text-gray-900"
            >
              Change member role
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Choose a new role for {memberToEdit.name}.
            </p>

            <label
              htmlFor="new-member-role"
              className="mb-2 mt-6 block text-sm font-medium text-gray-700"
            >
              Project role
            </label>

            <select
              id="new-member-role"
              value={newRole}
              onChange={(event) => setNewRole(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 outline-none focus:border-green-600 focus:ring-2 focus:ring-green-100"
            >
              {assignableRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setMemberToEdit(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={saveRoleChange}
                disabled={newRole === memberToEdit.role}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save changes
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Remove member confirmation */}
      {memberToRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-member-title"
            aria-describedby="remove-member-description"
            className="w-full max-w-md rounded-xl bg-white p-6 text-left shadow-xl"
          >
            <h2
              id="remove-member-title"
              className="text-xl font-bold text-gray-900"
            >
              Remove member?
            </h2>

            <p
              id="remove-member-description"
              className="mt-3 text-sm text-gray-600"
            >
              Are you sure you want to remove{' '}
              <strong>{memberToRemove.name}</strong> from this project?
              They will no longer appear in the members list.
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
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Remove member
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

export default Members
