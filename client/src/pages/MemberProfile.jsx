/**
 * client/src/pages/MemberProfile.jsx
 *
 * Member profile detail view reached from the Members page (client/src/pages/Members.jsx).
 * Displays member identity (avatar, name, role badge, username, email), membership metadata
 * (joined date, last activity), and a filterable list of Kanban tasks assigned to the member.
 * Receives member details from the parent page's GET /api/projects/:projectId/members
 * response and assigned tasks from GET /api/projects/:projectId/members/:memberId/tasks.
 *
 * Authorship (from git history across all team branches):
 * Created by Aiysha Asif on 2026-11-17 (origin branch members-page, commit "feat: complete members and member profile page")
 * Contributors:
 *   - Aiysha Asif (2 commits)
 *   - c24059454 (1 commit)
 *   - c24059454 (1 commit)
 * Commit history:
 *   2026-11-20 c24059454: Merge origin/members-page-S2-aiysha into Daniil-Sprint2
 *   2026-11-19 Aiysha Asif: Complete Members backend and Member Profile integration
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *   2026-11-17 Aiysha Asif: feat: complete members and member profile page
 *
 * SPRINT 4 - Profile Picture Integration.
 * - Displays the member's saved account profile picture from MongoDB.
 * - Reuses the shared UserAvatar component.
 * - Displays initials when no profile picture is available.
 * - Maintains consistency between My Profile, Members and Member Profile.
 * - Preserves existing styling, membership information and assigned tasks.
 *
 * SPRINT 6 - Task loading and readable statuses.
 * - Shows a loading message while assigned tasks are retrieved.
 * - Displays stored task statuses (for example "in-progress") as readable labels.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MemberRoleBadge from '../components/members/MemberRoleBadge'

// SPRINT 4 - Reuse the shared profile picture component.
import UserAvatar from '../components/UserAvatar'

import '../styles/MemberProfile.css'

// SPRINT 6 - Keep the status filter inside the viewport.
const taskStatuses = ['All tasks', 'To Do', 'In Progress', 'Review', 'Done']

function TaskStatusFilter({ value, onChange, disabled }) {
  const trigger = useRef(null)
  const panel = useRef(null)
  const [position, setPosition] = useState(null)

  function toggle() {
    if (position) {
      setPosition(null)
      return
    }
    const rect = trigger.current.getBoundingClientRect()
    const below = window.innerHeight - rect.bottom - 12
    const above = rect.top - 12
    const upward = below < 232 && above > below
    const width = Math.min(168, window.innerWidth - 16)
    setPosition({
      width,
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
      maxHeight: Math.max(0, upward ? above : below),
      ...(upward ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    })
  }

  useEffect(() => {
    if (!position) return
    panel.current?.querySelector('[aria-pressed="true"]')?.focus()
    const close = () => setPosition(null)
    const outside = (event) => {
      if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) close()
    }
    const keyboard = (event) => {
      if (event.key === 'Escape') {
        close()
        trigger.current?.focus()
      }
    }
    const scroll = (event) => {
      if (
        !(event.target instanceof Node) ||
        !panel.current?.contains(event.target)
      ) close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keyboard)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keyboard)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [position])

  return (
    <div className="member-profile-filter">
      <span id="member-task-status-label">Status</span>
      <button ref={trigger} type="button" className="member-profile-filter-trigger"
        disabled={disabled} aria-expanded={Boolean(position) && !disabled}
        aria-labelledby="member-task-status-label member-task-status-value"
        onClick={toggle}>
        <span id="member-task-status-value">{value}</span>
        <span aria-hidden="true">{position ? 'âŒƒ' : 'âŒ„'}</span>
      </button>
      {position && !disabled && createPortal(
        <div ref={panel} className="member-profile-filter-options" style={position}
          role="group" aria-label="Task status"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) setPosition(null)
          }}>
          {taskStatuses.map((status) => (
            <button key={status} type="button" aria-pressed={value === status}
              onClick={() => {
                onChange(status)
                setPosition(null)
                trigger.current?.focus()
              }}>
              {status}
            </button>
          ))}
        </div>, document.body
      )}
    </div>
  )
}

// SPRINT 6 - Convert a stored status such as "in-progress" into "In Progress".
function statusLabel(status) {
  if (!status) return 'Not started'
  if (['todo', 'to_do', 'to-do'].includes(status)) return 'To Do'

  return String(status)
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

/**
 * MemberProfile â€” renders the member detail view for a single project member.
 *
 * @param {Object} props - Component props passed from Members.jsx
 * @param {Object} props.member - Selected member from GET /api/projects/:projectId/members
 *   Contains: id, userId, name, email, username, picture, role,
 *   joinedAt, lastActivityAt, plus joined and activity (pre-formatted by Members.jsx)
 * @param {Array} props.tasks - Array of KanbanTask objects from GET /api/projects/:projectId/members/:memberId/tasks
 *   Each task has: id/_id, title/name, description, status, assignee, projectId, createdAt, updatedAt
 * @param {Function} props.onBack - Callback to navigate back to the Members page (#members)
 * @param {string} props.projectName - Display name of the current project (for breadcrumb)
 * @param {string} props.tasksWarning - Optional warning message from backend if task data is unavailable
 * @param {boolean} props.tasksLoading - Whether assigned tasks are being retrieved
 * @returns {JSX.Element|null} Member profile page or null if member prop is missing
 */
function MemberProfile({
  member,
  tasks = [],
  onBack,
  projectName = 'Selected project',
  tasksWarning = '',
  tasksLoading = false,
  onOpenTask,
}) {
  // Status filter state â€” controls which assigned tasks are shown
  // Default 'All tasks' shows every task; other options match Kanban board columns
  const [statusFilter, setStatusFilter] = useState('All tasks')

  // Guard: if no member data (e.g. race condition on route change), render nothing
  if (!member) return null

  // Tasks are already filtered for this member by the backend (GET /members/:memberId/tasks)
  // No additional client-side filtering by assignee needed
  const memberTasks = tasks

  /**
   * Normalizes a task's status string for consistent filtering.
   * Backend may return statuses like 'to_do', 'in-progress', 'in_review', 'done', 'completed'.
   * This converts to lowercase, replaces underscores/hyphens with spaces, trims.
   *
   * @param {Object} task - KanbanTask object
   * @returns {string} Normalized status string (e.g. 'to do', 'in progress', 'review', 'done')
   */
  function getStatus(task) {
    return String(task.status || '')
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .trim()
  }

  // Filter assigned tasks using the Kanban board statuses
  // Matches the four Kanban columns: To Do, In Progress, Review, Done
  const filteredTasks = memberTasks.filter((task) => {
    if (statusFilter === 'All tasks') {
      return true
    }

    const taskStatus = getStatus(task)

    // Complete Members backend and Member Profile integration â€” added by Aiysha Asif, 2026-11-19
    if (statusFilter === 'To Do') {
      return ['todo', 'to do'].includes(taskStatus)
    }

    if (statusFilter === 'In Progress') {
      return ['in progress', 'inprogress', 'doing'].includes(
        taskStatus
      )
    }

    if (statusFilter === 'Review') {
      return ['review', 'in review', 'inreview'].includes(
        taskStatus
      )
    }

    if (statusFilter === 'Done') {
      return ['done', 'completed'].includes(taskStatus)
    }

    return false
  })

  /**
   * Formats a date value (ISO string, Date object, or timestamp) to 'DD MMM YYYY' (en-GB).
   * Returns 'Not available' for falsy values; returns raw string if parsing yields invalid date.
   *
   * @param {string|Date|number|null|undefined} value - Date input from MongoDB
   * @returns {string} Formatted date or fallback string
   */
  function formatDate(value) {
    if (!value) return 'Not available'

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {
      return String(value)
    }

    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  // Membership dates â€” prefer direct fields, fall back to formatted alternatives
  // joined: ISO string from member.joinedAt; lastActivity: from member.lastActivityAt or member.activity
  const joinedDate =
    member.joined || formatDate(member.joinedAt)

  const lastActivity =
    member.lastActivity ||
    member.activity ||
    (member.lastActivityAt
      ? formatDate(member.lastActivityAt)
      : 'No activity yet')

  return (
    <div className="member-profile-page">
      <div className="member-profile-container">

        {/* ---- Section: Breadcrumb ---- */}
        {/* Home / Projects / <ProjectName> / Members / <member name> â€” same
            5-level trail every other project-scoped page follows, one level
            deeper than the plain Members page itself since this view is
            scoped to one member within it. */}
        <nav
          className="member-profile-breadcrumb"
          aria-label="Breadcrumb"
        >
          <a href="#home" className="member-profile-breadcrumb-link">Home</a>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

          <a href="#projects" className="member-profile-breadcrumb-link">Projects</a>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

          {/* Current project name (clickable in Members.jsx but static here) */}
          <span>{projectName}</span>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

          {/* Back button to Members page â€” uses button for keyboard accessibility */}
          <button
            type="button"
            className="member-profile-breadcrumb-link"
            onClick={onBack}
          >
            Members
          </button>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

          {/* Current page indicator â€” aria-current="page" for screen readers */}
          <span
            className="member-profile-breadcrumb-current"
            aria-current="page"
          >
            {member.name}
          </span>
        </nav>

        {/* ---- Section: Member Information Card ---- */}
        <section className="member-profile-info">
          <div className="member-profile-identity">

            {/* Member avatar â€” decorative, with initials as a fallback */}

            {/* SPRINT 4 - Display the member's saved account
                profile picture using the shared UserAvatar component.
                The picture arrives on the member record returned by the
                Members list (GET /members), where the server attaches it
                from the linked User account.

                Preserve the existing circular avatar styling.
                Display initials when no picture is available
                or when the saved image cannot be loaded. */}
            <UserAvatar
              name={member.name}
              picture={member.picture}
              className="member-profile-avatar"
            />

            {/* Member details â€” name, role badge, username, email */}
            <div className="member-profile-main-details">
              <h1 className="member-profile-name">
                {member.name}
              </h1>

              {/* Role badge + optional username */}
              <div className="member-profile-role-line">
                {/* MemberRoleBadge displays the assigned project role */}
                <MemberRoleBadge role={member.role} />

                {member.username && (
                  <span className="member-profile-username">
                    @{String(member.username).replace(/^@/, '')}
                  </span>
                )}
              </div>

              {/* Email with envelope icon â€” icon is decorative (aria-hidden) */}
              <div className="member-profile-email">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <rect
                    x="3"
                    y="5"
                    width="18"
                    height="14"
                    rx="2"
                  />
                  <path d="m3 7 9 6 9-6" />
                </svg>

                <span>{member.email}</span>
              </div>
            </div>
          </div>

          {/* Membership metadata â€” joined date and last activity */}
          <div className="member-profile-meta">
            <p>
              <span>Joined:</span>{' '}
              <strong>{joinedDate}</strong>
            </p>

            <p>
              <span>Last activity:</span>{' '}
              <strong>
                {lastActivity === 'Not available'
                  ? 'No activity yet'
                  : lastActivity}
              </strong>
            </p>
          </div>
        </section>

        {/* ---- Section: Assigned Tasks ---- */}
        <section className="member-profile-tasks">
          <div className="member-profile-tasks-header">
            <div>
              <h2 className="member-profile-section-title">
                Assigned tasks{tasksLoading ? '' : ` (${memberTasks.length})`}
              </h2>

              <p className="member-profile-tasks-description">
                Tasks assigned to {member.name}.
              </p>
            </div>

            {/* Task status filter â€” matches Kanban board columns */}
            <TaskStatusFilter
              value={statusFilter}
              onChange={setStatusFilter}
              disabled={tasksLoading}
            />
          </div>

          {/* Warning from backend if task data is unavailable (e.g. auth issue) */}
          {!tasksLoading && tasksWarning && (
            <p
              role="status"
              className="member-profile-tasks-description"
            >
              {tasksWarning}
            </p>
          )}

          {/* SPRINT 6 - Distinguish loading from an empty task list. */}
          {tasksLoading ? (
            <div className="member-profile-empty" role="status">
              <p>Loading assigned tasks...</p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="member-profile-empty">
              <h3>
                {tasksWarning && memberTasks.length === 0
                  ? 'Assigned tasks unavailable'
                  : memberTasks.length === 0
                    ? 'No tasks assigned yet'
                    : 'No matching tasks'}
              </h3>

              <p>
                {tasksWarning && memberTasks.length === 0
                  ? 'Task assignments cannot be confirmed for this member yet.'
                  : memberTasks.length === 0
                    ? `${member.name} does not have any assigned tasks yet.`
                    : 'Try selecting a different task status.'}
              </p>
            </div>
          ) : (
            <div className="member-profile-task-list">
              {filteredTasks.map((task) => {
                const id = task.id || task._id
                const title = task.title || task.name || 'Untitled task'
                return (
                  <button
                    key={id}
                    type="button"
                    className="member-profile-task-card"
                    disabled={!id || !onOpenTask}
                    onClick={() => onOpenTask(id)}
                    aria-label={`Open task: ${title}`}
                  >
                    <svg className="member-profile-task-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                      <rect x="4" y="4" width="16" height="16" rx="3" />
                      <path d="m8 12 3 3 5-6" />
                    </svg>
                    <span className="member-profile-task-content">
                      <strong>{title}</strong>
                      <span className="member-profile-task-description">{task.description || 'View task details'}</span>
                    </span>
                    <span className="member-profile-task-status">{statusLabel(task.status)}</span>
                    <svg className="member-profile-task-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </button>
                )
              })}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}

export default MemberProfile
