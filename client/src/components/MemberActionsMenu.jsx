
import { useEffect, useRef, useState } from 'react'

function MemberActionsMenu({
  member,
  currentUserRole,
  onChangeRole,
  onRemoveMember,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef(null)

  const isProtectedOwner = member.role === 'Owner'

  const canManage =
    currentUserRole === 'Owner' ||
    (currentUserRole === 'Admin' &&
      member.role !== 'Owner' &&
      member.role !== 'Admin')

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

    document.addEventListener('pointerdown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])

  // Owner cannot be changed or removed.
  if (isProtectedOwner) {
    return (
      <span
        title="The project owner cannot be modified"
        className="text-xs font-medium text-gray-400"
      >
        Protected
      </span>
    )
  }

  if (!canManage) {
    return <span className="text-gray-400">—</span>
  }

  return (
    <div ref={menuRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-label={`Actions for ${member.name}`}
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={() => setIsOpen((previous) => !previous)}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-green-700"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-5 w-5"
        >
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-30 mt-1 w-44 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          <button
            type="button"
            onClick={() => {
              setIsOpen(false)
              onChangeRole(member)
            }}
            className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
          >
            Change role
          </button>

          <button
            type="button"
            onClick={() => {
              setIsOpen(false)
              onRemoveMember(member)
            }}
            className="w-full rounded-md px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            Remove member
          </button>
        </div>
      )}
    </div>
  )
}

export default MemberActionsMenu
