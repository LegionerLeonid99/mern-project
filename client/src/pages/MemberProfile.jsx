
import { useState } from 'react'
import MemberRoleBadge from '../components/MemberRoleBadge'
import '../styles/MemberProfile.css'

function MemberProfile({
  member,
  tasks = [],
  onBack,
  projectName = 'Website Redesign',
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

  // Get tasks assigned to this member
  const memberTasks = tasks.filter((task) => {
    const assigneeId = task.assigneeId ?? task.assignedToId

    return String(assigneeId) === String(member.id)
  })

  // Format task statuses for filtering
  function getStatus(task) {
    return String(task.status || '')
      .toLowerCase()
      .replace(/[_-]/g, ' ')
      .trim()
  }

  // Filter assigned tasks by status
  const filteredTasks = memberTasks.filter((task) => {
    if (statusFilter === 'All tasks') {
      return true
    }

    if (statusFilter === 'Completed') {
      return ['completed', 'done'].includes(getStatus(task))
    }

    return getStatus(task) === statusFilter.toLowerCase()
  })

  // Use the same activity value as the Members table
  const lastActivity =
    member.lastActivity ||
    member.activity ||
    'No activity yet'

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
              <strong>
                {member.joined || member.joinedAt || 'Not available'}
              </strong>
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

            {/* Task status filter */}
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
                <option value="In progress">In progress</option>
                <option value="In review">In review</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          {/* Task list or empty message */}
          {filteredTasks.length === 0 ? (
            <div className="member-profile-empty">
              <h3>
                {memberTasks.length === 0
                  ? 'No tasks assigned yet'
                  : 'No matching tasks'}
              </h3>

              <p>
                {memberTasks.length === 0
                  ? `${member.name} does not have any assigned tasks yet.`
                  : 'Try selecting a different task status.'}
              </p>
            </div>
          ) : (
            <div className="member-profile-task-list">
              {filteredTasks.map((task) => (
                <article
                  key={task.id}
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
