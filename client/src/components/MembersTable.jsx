
import MemberRoleBadge from './MemberRoleBadge'
import MemberActionsMenu from './MemberActionsMenu'

// Generate initials from a member's name.
function getInitials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function MembersTable({
  members,
  currentUserRole,
  onChangeRole,
  onRemoveMember,
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full min-w-[950px] text-left text-sm">
        <thead className="border-b border-gray-200 bg-white">
          <tr className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            <th scope="col" className="px-5 py-4">
              Member
            </th>

            <th scope="col" className="px-5 py-4">
              Username
            </th>

            <th scope="col" className="px-5 py-4">
              Email
            </th>

            <th scope="col" className="px-5 py-4">
              Role
            </th>

            <th scope="col" className="px-5 py-4">
              Date joined
            </th>

            <th scope="col" className="px-5 py-4">
              Last activity
            </th>

            <th scope="col" className="px-5 py-4 text-right">
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-gray-100">
          {members.length === 0 ? (
            <tr>
              <td
                colSpan={7}
                className="px-5 py-12 text-center text-gray-500"
              >
                No members found.
              </td>
            </tr>
          ) : (
            members.map((member) => (
              <tr
                key={member.id}
                className="transition-colors hover:bg-gray-50"
              >
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700"
                    >
                      {getInitials(member.name)}
                    </div>

                    <span className="whitespace-nowrap font-semibold text-gray-900">
                      {member.name}
                    </span>
                  </div>
                </td>

                <td className="px-5 py-4 text-gray-600">
                  {member.username}
                </td>

                <td className="px-5 py-4 text-gray-600">
                  {member.email}
                </td>

                <td className="px-5 py-4">
                  <MemberRoleBadge role={member.role} />
                </td>

                <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                  {member.joined}
                </td>

                <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                  {member.activity}
                </td>

                <td className="px-5 py-4 text-right">
                  <MemberActionsMenu
                    member={member}
                    currentUserRole={currentUserRole}
                    onChangeRole={onChangeRole}
                    onRemoveMember={onRemoveMember}
                  />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="border-t border-gray-200 px-5 py-3 text-left text-xs text-gray-500">
        Showing {members.length}{' '}
        {members.length === 1 ? 'member' : 'members'}
      </div>
    </div>
  )
}

export default MembersTable

