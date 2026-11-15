
import { useEffect, useRef, useState } from 'react'

const roles = ['Owner', 'Admin', 'Developer', 'Observer']

function MembersToolbar({
  searchTerm,
  onSearchChange,
  selectedRoles,
  onRolesChange,
  onInviteClick,
  canInvite = true,
}) {
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const filterRef = useRef(null)
  const filterButtonRef = useRef(null)

  const activeCount = selectedRoles.length

  useEffect(() => {
    if (!isFilterOpen) return

    function handleOutsideClick(event) {
      if (!filterRef.current?.contains(event.target)) {
        setIsFilterOpen(false)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setIsFilterOpen(false)
        filterButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isFilterOpen])

  function toggleRole(role) {
    onRolesChange(
      selectedRoles.includes(role)
        ? selectedRoles.filter((item) => item !== role)
        : [...selectedRoles, role]
    )
  }

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      {/* Search and filter controls */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72 lg:w-80">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>

          <input
            type="search"
            aria-label="Search members"
            placeholder="Search members..."
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
            className="h-10 w-full rounded-md border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100"
          />
        </div>

        {/* Filter button and dropdown */}
        <div ref={filterRef} className="relative">
          <button
            ref={filterButtonRef}
            type="button"
            aria-label="Filter members by role"
            aria-haspopup="true"
            aria-expanded={isFilterOpen}
            onClick={() => setIsFilterOpen((open) => !open)}
            className={`flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 ${
              activeCount > 0
                ? 'border-green-600 bg-green-50 text-green-800'
                : 'border-gray-200 bg-white text-gray-700'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
              <path d="M13 4v6M7 14v6" />
            </svg>

            <span>Filters</span>

            {activeCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-green-100 px-1 text-xs font-semibold text-green-800">
                {activeCount}
              </span>
            )}

            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-3.5 w-3.5 transition-transform ${
                isFilterOpen ? 'rotate-180' : ''
              }`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {isFilterOpen && (
            <div
              className="absolute left-0 top-full z-30 mt-2 w-56 rounded-lg border border-gray-200 bg-white p-2 text-left shadow-lg"
            >
              {/* Dropdown heading */}
              <div className="flex items-center justify-between gap-2 px-2 py-2">
                <span className="text-sm font-semibold text-gray-900">
                  Filter by role
                </span>

                <button
                  type="button"
                  onClick={() => onRolesChange([])}
                  disabled={activeCount === 0}
                  className="text-xs text-gray-500 transition hover:text-green-700 disabled:cursor-default disabled:opacity-40"
                >
                  Clear all
                </button>
              </div>

              <div className="my-1 border-t border-gray-100" />

              {/* Role options */}
              {roles.map((role) => {
                const isSelected = selectedRoles.includes(role)

                return (
                  <button
                    key={role}
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    onClick={() => toggleRole(role)}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition ${
                      isSelected
                        ? 'bg-green-50 text-gray-900'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{role}</span>

                    {isSelected && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-4 w-4 text-green-700"
                      >
                        <path d="m5 12 4 4L19 6" />
                      </svg>
                    )}
                  </button>
                )
              })}

              <div className="mt-1 border-t border-gray-100 px-2 pt-2 pb-1">
                <p className="text-xs text-gray-500">
                  {activeCount === 0
                    ? 'Showing all roles'
                    : `${activeCount} ${
                        activeCount === 1 ? 'role' : 'roles'
                      } selected`}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Invite button on the far right */}
      {canInvite && (
        <button
          type="button"
          onClick={onInviteClick}
          className="flex h-10 items-center justify-center gap-2 rounded-md bg-green-700 px-4 text-sm font-semibold text-white transition hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Invite Member
        </button>
      )}
    </div>
  )
}

export default MembersToolbar
