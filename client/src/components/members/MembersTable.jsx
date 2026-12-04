// client/src/components/members/MembersTable.jsx
// SPRINT 3 - Display project members.
//
// This component:
// - Displays members of the selected project.
// - Shows member initials, names and email addresses.
// - Allows users to open profiles by clicking member names.
// - Reuses MemberRoleBadge to display project roles.
// - Displays joining dates and recent activity.
// - Displays member actions inside a three-dot dropdown.
// - Restricts role changes and removal using permissions.
// - Supports keyboard navigation.
// - Supports light and dark themes.
// - Supports smaller screens using horizontal scrolling (Sprint 3).
//
// SPRINT 6 - Display members as cards on phones.
// Use the shared date formatter for older activity dates.
// Keep one set of member actions for both layouts.
//
// API requests and permissions are handled by Members.jsx.
//
// SPRINT 4 - Member Activity Tracking.
// - Displays real activity timestamps recorded in MongoDB.
// - Formats recent activity into readable relative times.
// - Automatically refreshes activity labels every 30 seconds.
// - Displays the exact activity date and time when hovering.
// - Handles missing or invalid activity timestamps.
// - Preserves existing Sprint 3 member management functionality.
//
// SPRINT 4 - Profile Picture Integration.
// - Displays saved account profile pictures from MongoDB.
// - Reuses the shared UserAvatar component.
// - Displays initials when a profile picture is unavailable.
// - Maintains consistent profile pictures throughout KARDEX.
// - Preserves existing avatar styling and member functionality.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatDate } from '../../utils/formatDate'
import MemberRoleBadge from './MemberRoleBadge'

// SPRINT 4 - Reuse the shared profile picture component.
import UserAvatar from '../UserAvatar'

// SPRINT 4 - Convert a stored activity timestamp into
// a readable relative time for the Members table.
function formatLastActive(value, now) {
  // Handle members who have no recorded activity yet.
  if (!value) return 'Not available'

  const activityDate = new Date(value)

  // Prevent invalid timestamps from appearing in the table.
  if (Number.isNaN(activityDate.getTime())) {
    return 'Not available'
  }

  // Calculate the elapsed time since the member's last activity.
  const elapsed = Math.max(0, now - activityDate.getTime())

  const minutes = Math.floor(elapsed / 60000)
  const hours = Math.floor(minutes / 60)

  // Display recent activity using readable relative times.
  if (minutes < 1) {
    return 'Just now'
  }

  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  }

  // Compare calendar dates to identify yesterday.
  const today = new Date(now)
  const yesterday = new Date(now)

  yesterday.setDate(yesterday.getDate() - 1)

  if (activityDate.toDateString() === yesterday.toDateString()) {
    return 'Yesterday'
  }

  if (activityDate.toDateString() === today.toDateString()) {
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  }

  // Display older activity using the UK date format.
  return formatDate(activityDate) || 'Not available'
}

// SPRINT 4 - Provide the exact activity date and time
// when the user hovers over the Last Active value.
function getActivityTooltip(value) {
  if (!value) return 'No activity recorded yet'

  const date = new Date(value)

  // Handle invalid or unavailable activity timestamps.
  if (Number.isNaN(date.getTime())) {
    return 'No activity recorded yet'
  }

  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function MembersTable({
  members = [],
  canChangeRole,
  canRemoveMember,
  onViewProfile,
  onChangeRole,
  onRemoveMember,
}) {
  // SPRINT 3 - Store the currently opened member menu.
  const [openMenu, setOpenMenu] = useState(null)
  const menuRef = useRef(null)
  const triggerRef = useRef(null)

  // SPRINT 4 - Store the current time for relative activity labels.
  const [currentTime, setCurrentTime] = useState(() => Date.now())

  // SPRINT 4 - Refresh activity labels every 30 seconds.
  // This only updates the displayed time and does not make
  // additional API requests or record new member activity.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now())
    }, 30000)

    // Clear the timer when the component is removed.
    return () => window.clearInterval(interval)
  }, [])

  // Close the dropdown and optionally restore keyboard focus.
  function closeMenu(restoreFocus = false) {
    setOpenMenu(null)

    if (restoreFocus) {
      triggerRef.current?.focus()
    }
  }

  // Close the menu when clicking outside or pressing Escape.
  useEffect(() => {
    if (!openMenu) return

    function handleOutsideClick(event) {
      if (
        !menuRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setOpenMenu(null)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpenMenu(null)
        triggerRef.current?.focus()
      }
    }

    // Close the dropdown when the page position changes.
    function handlePositionChange(event) {
      // Allow scrolling inside the dropdown on short screens.
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      setOpenMenu(null)
    }

    document.addEventListener('pointerdown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', handlePositionChange)
    window.addEventListener('scroll', handlePositionChange, true)

    // Focus the first available action.
    menuRef.current?.querySelector('button')?.focus()

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', handlePositionChange)
      window.removeEventListener('scroll', handlePositionChange, true)
    }
  }, [openMenu])

  // Open or close the selected member's dropdown.
  function handleToggleMenu(event, member) {
    const memberKey = member.id || member.email

    if (openMenu?.memberKey === memberKey) {
      closeMenu(true)
      return
    }

    const button = event.currentTarget
    const rect = button.getBoundingClientRect()

    triggerRef.current = button

    // Position the menu within the visible browser window.
    const menuWidth = Math.min(190, window.innerWidth - 16)

    const left = Math.max(
      8,
      Math.min(
        rect.right - menuWidth,
        window.innerWidth - menuWidth - 8
      )
    )

    // Choose the side with more room if the menu will not fit below.
    const openAbove =
      window.innerHeight - rect.bottom < 170 &&
      rect.top > window.innerHeight - rect.bottom

    setOpenMenu({
      memberKey,
      left,
      width: menuWidth,
      maxHeight: Math.max(0, (openAbove ? rect.top : window.innerHeight - rect.bottom) - 14),
      top: openAbove ? undefined : rect.bottom + 6,
      bottom: openAbove
        ? window.innerHeight - rect.top + 6
        : undefined,
    })
  }

  // Close the dropdown before performing a member action.
  function handleAction(action, member) {
    closeMenu(true)
    action?.(member)
  }

  // Support keyboard navigation between dropdown actions.
  function handleMenuKeyDown(event) {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll('button') || []
    )

    if (!buttons.length) return

    const currentIndex = buttons.indexOf(document.activeElement)

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      buttons[(currentIndex + 1) % buttons.length]?.focus()
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      buttons[
        (currentIndex - 1 + buttons.length) % buttons.length
      ]?.focus()
    }

    if (event.key === 'Home') {
      event.preventDefault()
      buttons[0]?.focus()
    }

    if (event.key === 'End') {
      event.preventDefault()
      buttons[buttons.length - 1]?.focus()
    }

    if (event.key === 'Tab') {
      event.preventDefault()
      closeMenu(true)
    }
  }

  // Display a helpful message when no members are found.
  if (members.length === 0) {
    return (
      <div className="members-empty-state">
        <div className="members-empty-icon">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
          </svg>
        </div>

        <h3>No members found</h3>

        <p>
          Try searching for a different name or email address.
        </p>
      </div>
    )
  }

  return (
    <div className="members-table-wrapper">
      <table
        className="members-table"
        aria-label="Project members"
        role="table"
      >
        {/* Table column headings */}
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">Member</th>
            <th role="columnheader" scope="col">Role</th>
            <th role="columnheader" scope="col">Joined</th>
            <th role="columnheader" scope="col">Last active</th>
            <th role="columnheader" scope="col" className="member-actions-heading">
              Actions
            </th>
          </tr>
        </thead>

        {/* Display each project member */}
        <tbody role="rowgroup">
          {members.map((member) => {
            const memberKey = member.id || member.email

            // SPRINT 3 - Check role-based permissions.
            const allowRoleChange =
              typeof canChangeRole === 'function'
                ? canChangeRole(member)
                : Boolean(canChangeRole)

            const allowRemoval =
              typeof canRemoveMember === 'function'
                ? canRemoveMember(member)
                : Boolean(canRemoveMember)

            const isMenuOpen =
              openMenu?.memberKey === memberKey

            return (
              <tr key={memberKey} role="row">

                {/* Member avatar and personal information */}
                <td role="cell" className="member-cell-identity">
                  <div className="member-identity">

                    {/* SPRINT 4 - Display the saved account profile
                        picture using the shared UserAvatar component.
                        Preserve the existing circular avatar styling
                        and automatically fall back to initials. */}
                    <UserAvatar
                      name={member.name}
                      picture={member.picture}
                      className="member-avatar"
                    />

                    <div className="member-information">

                      {/* SPRINT 3 - Open the profile by clicking the name */}
                      <button
                        type="button"
                        className="member-name member-name-link"
                        onClick={() => onViewProfile?.(member)}
                        title={`View ${member.name || 'member'}'s profile`}
                      >
                        {member.name || 'Unknown member'}
                      </button>

                      {/* Member email address */}
                      <span className="member-email">
                        {member.email}
                      </span>
                    </div>
                  </div>
                </td>

                {/* Reusable project role badge */}
                <td role="cell" className="member-cell-role">
                  <span className="member-mobile-label" aria-hidden="true">Role</span>
                  <MemberRoleBadge role={member.role} />
                </td>

                {/* Date the member joined the project */}
                <td role="cell" className="member-cell-joined">
                  <span className="member-mobile-label" aria-hidden="true">Joined</span>
                  <span className="member-date">
                    {member.joined || 'Not available'}
                  </span>
                </td>

                {/* SPRINT 4 - Display the member's latest activity.
                    Use the stored MongoDB timestamp to calculate
                    a readable relative time. The exact timestamp
                    is available through the hover tooltip. */}
                <td role="cell" className="member-cell-activity">
                  <span className="member-mobile-label" aria-hidden="true">Last active</span>
                  <span
                    className="member-activity"
                    title={getActivityTooltip(member.lastActivityAt)}
                  >
                    {formatLastActive(
                      member.lastActivityAt,
                      currentTime
                    )}
                  </span>
                </td>

                {/* SPRINT 3 - Member management dropdown */}
                <td role="cell" className="member-cell-actions">
                  <div className="member-actions">

                    {/* Three-dot menu button */}
                    <button
                      type="button"
                      className="member-menu-trigger"
                      aria-label={`Actions for ${member.name || 'member'}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      title="Member actions"
                      onClick={(event) =>
                        handleToggleMenu(event, member)
                      }
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="5" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="12" cy="19" r="1.8" />
                      </svg>
                    </button>

                    {/* Render outside the table to prevent clipping */}
                    {isMenuOpen &&
                      createPortal(
                        <div
                          ref={menuRef}
                          role="menu"
                          aria-label={`Actions for ${member.name || 'member'}`}
                          className="member-actions-dropdown"
                          onKeyDown={handleMenuKeyDown}
                          style={{
                            position: 'fixed',
                            left: openMenu.left,
                            top: openMenu.top,
                            bottom: openMenu.bottom,
                            width: openMenu.width,
                            maxHeight: openMenu.maxHeight,
                            overflowY: 'auto',
                          }}
                        >

                          {/* Open the member's individual profile */}
                          <button
                            type="button"
                            role="menuitem"
                            className="member-dropdown-item"
                            onClick={() =>
                              handleAction(onViewProfile, member)
                            }
                          >
                            <svg
                              width="17"
                              height="17"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="8" r="4" />
                              <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                            </svg>

                            View profile
                          </button>

                          {/* Only show role editing when permitted */}
                          {allowRoleChange && (
                            <button
                              type="button"
                              role="menuitem"
                              className="member-dropdown-item"
                              onClick={() =>
                                handleAction(onChangeRole, member)
                              }
                            >
                              <svg
                                width="17"
                                height="17"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                                <path d="m9 12 2 2 4-4" />
                              </svg>

                              Change role
                            </button>
                          )}

                          {/* Only show removal when permitted */}
                          {allowRemoval && (
                            <>
                              <div
                                className="member-dropdown-divider"
                                role="separator"
                              />

                              <button
                                type="button"
                                role="menuitem"
                                className="member-dropdown-item member-dropdown-remove"
                                onClick={() =>
                                  handleAction(onRemoveMember, member)
                                }
                              >
                                <svg
                                  width="17"
                                  height="17"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.7"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="M3 6h18" />
                                  <path d="M8 6V4h8v2" />
                                  <path d="m19 6-1 14H6L5 6" />
                                  <path d="M10 10v6M14 10v6" />
                                </svg>

                                Remove member
                              </button>
                            </>
                          )}
                        </div>,
                        document.body
                      )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default MembersTable
