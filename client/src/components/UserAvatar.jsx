
 // client/src/components/UserAvatar.jsx
// SPRINT 4 - Shared user profile picture component.
//
// This component:
// - Displays the user's saved profile picture.
// - Displays initials when no profile picture is available.
// - Handles missing or unsuccessful image loading.
// - Supports different avatar sizes using existing CSS classes.
// - Preserves existing light and dark mode styling.
// - Provides consistent profile pictures throughout KARDEX.
// - Can be reused by Members, Member Profile, Header,
//   Dashboard, task assignees and recent login accounts.

import { useState } from 'react'

// SPRINT 4 - Generate initials when a profile picture
// has not been uploaded or cannot be displayed.
function getInitials(name) {
  if (typeof name !== 'string' || !name.trim()) {
    return '?'
  }

  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  )
}

// SPRINT 4 - Reusable component for displaying user avatars.
function UserAvatar({
  name,
  picture,
  className = '',
}) {
  // Store the picture that failed to load.
  // This allows a newly uploaded picture to display correctly
  // without retaining the previous image loading error.
  const [failedPicture, setFailedPicture] = useState(null)

  // Check whether a valid picture is available.
  const hasPicture =
    typeof picture === 'string' &&
    Boolean(picture.trim()) &&
    failedPicture !== picture

  // Generate initials as a fallback.
  const initials = getInitials(name)

  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        overflow: 'hidden',
      }}
    >
      {/* SPRINT 4 - Display the saved profile picture
          using the existing avatar size and styling. */}
      {hasPicture ? (
        <img
          src={picture}
          alt=""
          draggable={false}
          onError={() => setFailedPicture(picture)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            borderRadius: '50%',
            display: 'block',
          }}
        />
      ) : (
        // Display initials when no picture is available.
        initials
      )}
    </div>
  )
}

// Export the shared avatar component for use throughout KARDEX.
export default UserAvatar
