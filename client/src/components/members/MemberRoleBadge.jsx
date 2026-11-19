
const roleStyles = {
  Owner: 'bg-green-100 text-green-800',
  Developer: 'bg-blue-100 text-blue-800',
  Observer: 'bg-gray-100 text-gray-700',

  // ADDED: Six new project roles
  Designer: 'bg-purple-100 text-purple-800',
  'Senior Developer': 'bg-indigo-100 text-indigo-800',
  'Junior Developer': 'bg-sky-100 text-sky-800',
  'UI Designer': 'bg-pink-100 text-pink-800',
  Tester: 'bg-orange-100 text-orange-800',
  'Project Manager': 'bg-teal-100 text-teal-800',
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
