
import { useState } from 'react'
import MemberRoleBadge from '../components/members/MemberRoleBadge'
import '../styles/MemberProfile.css'

function MemberProfile({
  member,
  tasks = [],
  onBack,
  projectName = 'Selected project',
  tasksWarning = '',
}) {
  const [statusFilter, setStatusFilter] = useState('All tasks')

  if (!member) return null

  // Get the member's initials
  const initials = (member.name || '?')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  // Tasks are already filtered for this member by the backend.
  const memberTasks = tasks

  // Format task statuses for filtering
  function getStatus(task) {
    return String(task.status || '')
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .trim()
  }

  // Filter assigned tasks using the Kanban board statuses
  const filteredTasks = memberTasks.filter((task) => {
    if (statusFilter === 'All tasks') {
      return true
    }

    const taskStatus = getStatus(task)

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

  // Format dates received from MongoDB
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

        {/* Breadcrumb */}
        <nav
          className="member-profile-breadcrumb"
          aria-label="Breadcrumb"
        >
          <a href="#projects" className="member-profile-breadcrumb-link">Projects</a>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

          <span>{projectName}</span>

          <span
            className="member-profile-breadcrumb-divider"
            aria-hidden="true"
          >
            /
          </span>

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

          <span
            className="member-profile-breadcrumb-current"
            aria-current="page"
          >
            {member.name}
          </span>
        </nav>

        {/* Member information */}
        <section className="member-profile-info">
          <div className="member-profile-identity">

            {/* Member avatar */}
            <div
              className="member-profile-avatar"
              aria-hidden="true"
            >
              {initials}
            </div>

            {/* Member details */}
            <div className="member-profile-main-details">
              <h1 className="member-profile-name">
                {member.name}
              </h1>

              <div className="member-profile-role-line">
                <MemberRoleBadge role={member.role} />

                {member.username && (
                  <span className="member-profile-username">
                    @{String(member.username).replace(/^@/, '')}
                  </span>
                )}
              </div>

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

          {/* Membership details */}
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

        {/* Assigned tasks */}
        <section className="member-profile-tasks">
          <div className="member-profile-tasks-header">
            <div>
              <h2 className="member-profile-section-title">
                Assigned tasks ({memberTasks.length})
              </h2>

              <p className="member-profile-tasks-description">
                Tasks assigned to {member.name}.
              </p>
            </div>

            {/* Task status filter - matches Kanban board */}
            <div className="member-profile-filter">
              <label htmlFor="member-task-status">
                Status
              </label>

              <select
                id="member-task-status"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value)
                }
              >
                <option value="All tasks">All tasks</option>
                <option value="To Do">To Do</option>
                <option value="In Progress">In Progress</option>
                <option value="Review">Review</option>
                <option value="Done">Done</option>
              </select>
            </div>
          </div>

          {/* Warning from backend if task data is unavailable */}
          {tasksWarning && (
            <p
              role="status"
              className="member-profile-tasks-description"
            >
              {tasksWarning}
            </p>
          )}

          {/* Task list or empty message */}
          {filteredTasks.length === 0 ? (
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
              {filteredTasks.map((task) => (
                <article
                  key={task.id || task._id}
                  className="member-profile-task-card"
                >
                  <div>
                    <h3>
                      {task.title || task.name || 'Untitled task'}
                    </h3>

                    {task.description && (
                      <p>{task.description}</p>
                    )}
                  </div>

                  <span className="member-profile-task-status">
                    {task.status || 'Not started'}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}

export default MemberProfile
