// SPRINT 3 - Display project member roles.
//
// This component:
// - Displays a badge for each project role.
// - Uses different colours to distinguish roles.
// - Keeps role names consistently formatted.
// - Light colours come from the classes below. Dark and vice colours are
//   set in Members.css and MemberProfile.css, because the site switches
//   theme with data-theme and not the browser's dark mode.
// - Is reused inside MembersTable.jsx.

// Define the colours for each project role.
const roleStyles = {
  owner:
    'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',

  'project manager':
    'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',

  developer:
    'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',

  'senior developer':
    'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',

  'junior developer':
    'bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200',

  designer:
    'bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-200',

  'ui designer':
    'bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-200',

  tester:
    'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',

  observer:
    'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',

  member:
    'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
}

// Reusable component for displaying a member's role.
function MemberRoleBadge({ role }) {
  // Use Member as the default role.
  const currentRole = role || 'Member'

  // Normalise the role before selecting its colours.
  const roleKey = currentRole.trim().toLowerCase()

  // Use default colours for unrecognised roles.
  const badgeStyle =
    roleStyles[roleKey] || roleStyles.member

  // Format the role name for display.
  const roleLabel =
    roleKey === 'ui designer'
      ? 'UI Designer'
      : roleKey.replace(
          /\b\w/g,
          (letter) => letter.toUpperCase()
        )

  // Display the role using the selected badge colours.
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${badgeStyle}`}
    >
      {roleLabel}
    </span>
  )
}

// Export the component for use in other files.
export default MemberRoleBadge