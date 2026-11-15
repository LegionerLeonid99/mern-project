
const roleStyles = {
  Owner: 'bg-green-100 text-green-800',
  Admin: 'bg-purple-100 text-purple-800',
  Developer: 'bg-blue-100 text-blue-800',
  Observer: 'bg-gray-100 text-gray-700',
}

function MemberRoleBadge({ role }) {
  const colourClass = roleStyles[role] ?? roleStyles.Observer

  return (
    <span
      className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${colourClass}`}
    >
      {role}
    </span>
  )
}

export default MemberRoleBadge

