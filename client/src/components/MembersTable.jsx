
import { useEffect, useRef, useState } from 'react'
import MemberRoleBadge from './MemberRoleBadge'

const avatarStyles = [
  'bg-green-100 text-green-800',
  'bg-blue-100 text-blue-800',
  'bg-purple-100 text-purple-800',
  'bg-amber-100 text-amber-800',
]

// Get the initials for the member avatar
function getInitials(name) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

// Member actions dropdown
function MemberActionsMenu({
  member,
  currentUserRole,
  onViewProfile,
  onChangeRole,
  onRemoveMember,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef(null)

  const canManage =
    currentUserRole === 'Owner' && member.role !== 'Owner'

  // Close the menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return

    function handleOutsideClick(event) {
      if (!menuRef.current?.contains(event.target)) {
        setIsOpen(false)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])

  // Members without management permission can only view profiles
  if (!canManage) {
    return (
      <button
        type="button"
        onClick={() => onViewProfile(member)}
        className="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:border-green-700 hover:text-green-700"
      >
        View
      </button>
    )
  }

  function handleAction(callback) {
    setIsOpen(false)
    callback(member)
  }

  return (
    <div ref={menuRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-label={`Actions for ${member.name}`}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={() => setIsOpen((previous) => !previous)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 transition hover:border-green-700 hover:text-green-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-4 w-4"
        >
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 w-44 rounded-lg border border-gray-200 bg-white py-1 text-left shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onViewProfile)}
            className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50"
          >
            View profile
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onChangeRole)}
            className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50"
          >
            Change role
          </button>

          <div className="my-1 border-t border-gray-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onRemoveMember)}
            className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            Remove member
          </button>
        </div>
      )}
    </div>
  )
}

// Show the member's last activity
function ActivityIndicator({ activity }) {
  const isToday = activity === 'Today'
  const isYesterday = activity === 'Yesterday'

  const dotColor = isToday
    ? 'bg-green-600'
    : isYesterday
      ? 'bg-amber-400'
      : 'bg-gray-300'

  const label =
    isToday || isYesterday ? activity : 'No activity yet'

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm text-gray-600">
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
      />
      {label}
    </span>
  )
}

// Members table
function MembersTable({
  members,
  currentUserRole,
  onViewProfile,
  onChangeRole,
  onRemoveMember,
}) {
  return (
    // The outer border is handled by Members.css
    <div className="bg-white">
      {/* Desktop table */}
      <div className="hidden md:block">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[35%]" />
            <col className="w-[15%]" />
            <col className="w-[17%]" />
            <col className="w-[23%]" />
            <col className="w-[10%]" />
          </colgroup>

          <thead className="bg-white">
            <tr>
              <th scope="col" className="px-5 py-3">
                Member
              </th>

              <th scope="col" className="px-4 py-3">
                Role
              </th>

              <th scope="col" className="px-4 py-3">
                Joined
              </th>

              <th scope="col" className="px-4 py-3">
                Last activity
              </th>

              <th scope="col" className="px-4 py-3 text-right">
                Actions
              </th>
            </tr>
          </thead>

          <tbody>
            {members.map((member, index) => (
              <tr key={member.id}>
                {/* Member details */}
                <td className="px-5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        avatarStyles[index % avatarStyles.length]
                      }`}
                    >
                      {getInitials(member.name)}
                    </span>

                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onViewProfile(member)}
                        aria-label={`View ${member.name}'s profile`}
                        className="member-name-link block max-w-full truncate"
                      >
                        {member.name}
                      </button>

                      <p className="!m-0 mt-0.5 truncate text-xs text-gray-500">
                        {member.email}
                      </p>
                    </div>
                  </div>
                </td>

                {/* Member role */}
                <td className="px-4 py-3">
                  <MemberRoleBadge role={member.role} />
                </td>

                {/* Joined date */}
                <td className="px-4 py-3 text-sm text-gray-600">
                  {member.joined}
                </td>

                {/* Last activity */}
                <td className="px-4 py-3">
                  <ActivityIndicator activity={member.activity} />
                </td>

                {/* Member actions */}
                <td className="px-4 py-3 text-right">
                  <MemberActionsMenu
                    member={member}
                    currentUserRole={currentUserRole}
                    onViewProfile={onViewProfile}
                    onChangeRole={onChangeRole}
                    onRemoveMember={onRemoveMember}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile member cards */}
      <div className="divide-y divide-gray-100 md:hidden">
        {members.map((member, index) => (
          <div key={member.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    avatarStyles[index % avatarStyles.length]
                  }`}
                >
                  {getInitials(member.name)}
                </span>

                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onViewProfile(member)}
                    aria-label={`View ${member.name}'s profile`}
                    className="member-name-link block max-w-full truncate"
                  >
                    {member.name}
                  </button>

                  <p className="!m-0 truncate text-xs text-gray-500">
                    {member.email}
                  </p>
                </div>
              </div>

              <MemberActionsMenu
                member={member}
                currentUserRole={currentUserRole}
                onViewProfile={onViewProfile}
                onChangeRole={onChangeRole}
                onRemoveMember={onRemoveMember}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <MemberRoleBadge role={member.role} />

              <span className="text-xs text-gray-500">
                Joined {member.joined}
              </span>

              <ActivityIndicator activity={member.activity} />
            </div>
          </div>
        ))}
      </div>

      {/* Empty search results */}
      {members.length === 0 && (
        <p className="!m-0 px-5 py-10 text-center text-sm text-gray-500">
          No members found.
        </p>
      )}

      {/* Member count */}
      <div className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
        Showing {members.length}{' '}
        {members.length === 1 ? 'member' : 'members'}
      </div>
    </div>
  )
}

export default MembersTable
