// Members.jsx
// SPRINT 3 - Manage membership for the selected project.
// Load project members and permissions from the backend.
// Search members by name, username or email.
// Create secure invitations and display pending invitations.
// Allow authorised users to change roles and remove members.
// Display individual member profiles and assigned tasks.
// Keep the modal interfaces in separate React components.
// Keep the existing Members page header and navigation.
// The backend remains responsible for enforcing permissions.

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/projects'
import {
  loadMembers,
  inviteMember,
  changeMemberRole,
  removeMember,
  loadMemberTasks,
} from '../api/membersApi'
import { INVITE_ROLES, rolesFor, roleLabel } from '../utils/projectRoles'
import { formatDate as sharedFormatDate } from '../utils/formatDate'
import { PENDING_OPEN_MEMBER_KEY } from '../utils/memberLinks'
import Breadcrumb from '../components/Breadcrumb'

// SPRINT 6 - Use the shared API modules instead of sending requests here.
// Members components
import MembersTable from '../components/members/MembersTable'
import PendingInvitations from '../components/members/PendingInvitations'
import InviteMemberModal from '../components/members/InviteMemberModal'
import ChangeRoleModal from '../components/members/ChangeRoleModal'
import RemoveMemberModal from '../components/members/RemoveMemberModal'

// Invitation components
import InvitationCreatedModal from '../components/invitations/InvitationCreatedModal'
import AcceptInvitationModal from '../components/invitations/AcceptInvitationModal'

// Member profile and page styling
import MemberProfile from './MemberProfile'
import '../styles/Members.css'

// SPRINT 6 - Use the same roles and date formatting as the Projects page.
// Keep the display labels used by the membership dialogs.
const assignableRoles = INVITE_ROLES.map((role) => role.label)
const manageableRoles = rolesFor('project manager').map((role) => role.label)

function displayRole(role) {
  if (!role) return 'Member'
  return roleLabel(role.trim().toLowerCase())
}

// Keep the existing fallback for missing dates.
function formatDate(value) {
  return sharedFormatDate(value) || 'Not available'
}

// Prepare member records for the table and profile components.
function formatMember(member) {
  return {
    ...member,
    id: member.id || member.email,
    name: member.name || '',
    email: member.email || '',
    username: member.username || '',
    role: displayRole(member.role),
    joined: formatDate(member.joinedAt),
    activity: formatDate(member.lastActivityAt),
  }
}

// Read the project selected by the user.
function readStoredProjectId() {
  try {
    return localStorage.getItem('activeProjectId') || ''
  } catch {
    return ''
  }
}

// SPRINT 3 - Generate a private invitation link.
function createInvitationLink(invitation) {
  const url = new URL(window.location.href)

  // Remove unrelated query parameters from the link.
  url.search = ''

  url.searchParams.set(
    'inviteProject',
    invitation.projectId
  )

  url.searchParams.set(
    'inviteToken',
    invitation.token
  )

  // Open the existing Members invitation acceptance dialog.
  url.hash = 'members'

  return url.toString()
}

// Read the project ID and token from an invitation link.
function parseInvitationLink(value) {
  try {
    const url = new URL(value.trim())

    const projectId =
      url.searchParams.get('inviteProject')

    const token =
      url.searchParams.get('inviteToken')

    // Check the expected project ID and token formats.
    if (
      !projectId ||
      !/^[a-f0-9]{24}$/i.test(projectId) ||
      !token ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      return null
    }

    // The backend validates the actual invitation.
    return { projectId, token }
  } catch {
    return null
  }
}

// Remove invitation credentials from the current browser URL.
function clearInvitationUrl() {
  const url = new URL(window.location.href)

  url.searchParams.delete('inviteProject')
  url.searchParams.delete('inviteToken')

  window.history.replaceState(
    window.history.state,
    '',
    url.toString()
  )
}

// SPRINT 3 - Accept an invitation using the signed-in account.
async function acceptProjectInvitation(invitation) {
  return api(`/${encodeURIComponent(invitation.projectId)}/accept-invitation`, {
    method: 'POST',
    body: JSON.stringify({ token: invitation.token }),
  })
}

function Members() {
  // Selected project and its member records.
  const [projectId, setProjectId] = useState(
    readStoredProjectId
  )

  const [members, setMembers] = useState([])

  // Restore the selected project name when the page opens.
  const [projectName, setProjectName] = useState(() => {
    try {
      return (
        localStorage.getItem('activeProjectName') ||
        'Selected project'
      )
    } catch {
      return 'Selected project'
    }
  })

  // SPRINT 3 - Membership permissions returned by the backend.
  const [currentMember, setCurrentMember] = useState(null)
  const [permissions, setPermissions] = useState([])

  // General page state.
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)

  // Invitation creation state.
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteError, setInviteError] = useState('')

  // Invitations that have not been accepted.
  const [pendingInvitations, setPendingInvitations] =
    useState([])

  // Keep the newly generated invitation in React state only.
  const [generatedInvitation, setGeneratedInvitation] =
    useState(null)

  const [copyMessage, setCopyMessage] = useState('')

  // Open the acceptance dialog when a valid link is detected.
  const [isAcceptOpen, setIsAcceptOpen] = useState(
    () => Boolean(
      parseInvitationLink(window.location.href)
    )
  )

  // Read the invitation before removing it from the address bar.
  const [acceptLink, setAcceptLink] = useState(() =>
    parseInvitationLink(window.location.href)
      ? window.location.href
      : ''
  )

  const [acceptError, setAcceptError] = useState('')
  const [accepting, setAccepting] = useState(false)
  const [acceptSuccess, setAcceptSuccess] = useState('')

  // Member role editing and removal state.
  const [memberToEdit, setMemberToEdit] = useState(null)
  const [newRole, setNewRole] = useState('Junior Developer')
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [roleError, setRoleError] = useState('')

  // Selected member profile and assigned tasks.
  const [selectedMemberId, setSelectedMemberId] =
    useState(null)

  const [profileTasks, setProfileTasks] = useState([])

  const [profileTasksWarning, setProfileTasksWarning] =
    useState('')

  // SPRINT 6 - Track the active task request and the last authorised
  // workspace independently of React renders.
  const [profileTasksLoading, setProfileTasksLoading] = useState(false)
  const profileRequestRef = useRef(null)
  const profileSelectionRef = useRef(null)
  const workspaceRef = useRef(null)
  // A membership write (invite, role change, remove) can finish after the
  // user has switched project or the page has refreshed. To stop an old
  // response overwriting newer data, each write records the workspace
  // version when it starts, and its result is only applied if that version
  // still matches. Only one write can run at a time.
  const workspaceVersionRef = useRef(0)
  const membershipWriteRef = useRef(null)
  const mountedRef = useRef(false)

  function beginMembershipWrite() {
    if (membershipWriteRef.current) return null
    const operation = { version: workspaceVersionRef.current, projectId }
    membershipWriteRef.current = operation
    setSaving(true)
    return operation
  }

  function isCurrentWrite(operation) {
    return mountedRef.current &&
      membershipWriteRef.current === operation &&
      workspaceVersionRef.current === operation.version
  }

  function finishMembershipWrite(operation) {
    if (membershipWriteRef.current !== operation) return
    membershipWriteRef.current = null
    if (!mountedRef.current) return
    setSaving(false)
    // A write may have completed after a refresh. Re-read server state
    // rather than applying its old response to the current workspace.
    if (workspaceVersionRef.current !== operation.version) {
      window.dispatchEvent(new Event('projectschange'))
    }
  }

  // Cancel obsolete requests before changing profiles or workspaces.
  const cancelProfileRequest = useCallback(() => {
    profileRequestRef.current?.abort()
    profileRequestRef.current = null
  }, [])

  // Only the current request may update the selected member's task state.
  const loadProfileTasks = useCallback(async (activeProjectId, memberId, canViewTasks) => {
    cancelProfileRequest()
    setProfileTasks([])
    setProfileTasksWarning('')
    setProfileTasksLoading(false)

    if (!canViewTasks) {
      setProfileTasksWarning('You do not have permission to view project tasks.')
      return
    }

    const controller = new AbortController()
    profileRequestRef.current = controller
    setProfileTasksLoading(true)

    try {
      const result = await loadMemberTasks(
        activeProjectId, memberId, controller.signal
      )

      if (controller.signal.aborted || profileRequestRef.current !== controller) return

      setProfileTasks(Array.isArray(result.data) ? result.data : [])
      setProfileTasksWarning(result.meta?.warning || '')
    } catch (error) {
      if (!controller.signal.aborted && profileRequestRef.current === controller) {
        setProfileTasksWarning(error.message)
      }
    } finally {
      if (profileRequestRef.current === controller) {
        profileRequestRef.current = null
        setProfileTasksLoading(false)
      }
    }
  }, [cancelProfileRequest])

  // SPRINT 3 - Load the selected project and its members.
  const loadWorkspaceMembers = useCallback(
    async (signal) => {
      // SPRINT 6 - Hide old data until the server confirms access again.
      // Retain only the selection reference so a same-workspace refresh
      // can reopen the profile after membership and permissions are checked.
      workspaceVersionRef.current += 1
      cancelProfileRequest()
      setProfileTasksLoading(false)
      // Clear data and permissions from the previous project.
      setLoading(true)
      setPermissions([])
      setCurrentMember(null)
      setMembers([])
      setPendingInvitations([])
      setSelectedMemberId(null)
      setProfileTasks([])
      setProfileTasksWarning('')
      setIsInviteOpen(false)
      setGeneratedInvitation(null)
      setCopyMessage('')
      setMemberToEdit(null)
      setRoleError('')
      setMemberToRemove(null)
      setMessage('')
      setMessageIsError(false)

      let resolvedProject = null

      try {
        // Load projects accessible to the signed-in user.
        const projects = await api('', { signal, cache: 'no-store' })

        if (signal?.aborted) return

        const projectsList = Array.isArray(projects) ? projects : []

        // Restore the saved project if it is still accessible.
        const storedId = readStoredProjectId()

        const activeProject =
          projectsList.find(
            (item) => String(item.id || item._id) === String(storedId)
          ) ||
          projectsList[0] ||
          null

        const resolvedId = activeProject
          ? activeProject.id || activeProject._id
          : ''

        // Handle accounts that do not belong to any projects.
        if (!resolvedId) {
          workspaceRef.current = null
          profileSelectionRef.current = null
          setProjectId('')
          setProjectName('No project selected')
          setMembers([])

          try {
            localStorage.removeItem('activeProjectId')
            localStorage.removeItem('activeProjectName')
          } catch {
            // Browser storage may be unavailable.
          }

          setMessageIsError(false)
          setMessage(
            'Create a project from the Projects page or accept an invitation to join an existing project.'
          )

          return
        }

        resolvedProject = activeProject

        // Store the accessible project for other Kardex pages.
        try {
          localStorage.setItem(
            'activeProjectId',
            resolvedId
          )

          localStorage.setItem(
            'activeProjectName',
            activeProject.name
          )
        } catch {
          // Continue loading if browser storage is unavailable.
        }

        setProjectId(resolvedId)
        setProjectName(activeProject.name)

        // Load members and their permission metadata.
        const result = await loadMembers(resolvedId, signal)

        if (signal?.aborted) return

        const loadedMembers = Array.isArray(result.data)
          ? result.data
          : []

        setMembers(loadedMembers.map(formatMember))
        setMessage('')
        setMessageIsError(false)

        // Identify the signed-in user's project membership.
        setCurrentMember(
          result.meta?.currentMember
            ? formatMember(result.meta.currentMember)
            : null
        )

        // Use permissions supplied by the backend.
        setPermissions(
          Array.isArray(result.meta?.permissions)
            ? result.meta.permissions
            : []
        )

        // SPRINT 6 - Restore a profile only for the same authenticated
        // member and project, and only if the selected member still exists.
        const actor = result.meta?.currentMember
        const actorId = String(actor?.userId || actor?.email || '')
        const nextPermissions = Array.isArray(result.meta?.permissions)
          ? result.meta.permissions
          : []
        const previousWorkspace = workspaceRef.current
        const selectedId = profileSelectionRef.current
        const sameWorkspace = Boolean(actorId) &&
          previousWorkspace?.actorId === actorId &&
          previousWorkspace?.projectId === String(resolvedId)

        workspaceRef.current = { projectId: String(resolvedId), actorId }

        if (
          sameWorkspace &&
          selectedId &&
          nextPermissions.includes('view_members') &&
          loadedMembers.some((member) => (member.id || member.email) === selectedId)
        ) {
          setSelectedMemberId(selectedId)
          // Fetch fresh tasks using the newly confirmed permissions.
          void loadProfileTasks(resolvedId, selectedId, nextPermissions.includes('view_tasks'))
        } else {
          profileSelectionRef.current = null
        }

        // Load invitations containing expiry and role details.
        const invitationDetails = Array.isArray(
          activeProject.inviteDetails
        )
          ? activeProject.inviteDetails
          : []

        // Older invitations contain email addresses only.
        const legacyInvitations = (
          Array.isArray(activeProject.invites)
            ? activeProject.invites
            : []
        )
          .filter(
            (email) =>
              !invitationDetails.some(
                (invitation) =>
                  invitation.email === email
              )
          )
          .map((email) => ({
            email,
            role: 'member',
            expiresAt: null,
            status: 'expired',
          }))

        // Include legacy invitations so they can be reissued.
        setPendingInvitations([
          ...invitationDetails,
          ...legacyInvitations,
        ])
      } catch (error) {
        // Cancelled requests do not need an error message.
        if (
          error.name !== 'AbortError' &&
          !signal?.aborted
        ) {
          workspaceRef.current = null
          profileSelectionRef.current = null
          cancelProfileRequest()
          setProfileTasksLoading(false)
          // Clear stale member data when loading fails, but preserve the
          // selected project identity if it was already resolved.
          setMembers([])
          setPermissions([])
          setCurrentMember(null)
          setPendingInvitations([])
          if (!resolvedProject) {
            setProjectId('')
            setProjectName('No project selected')
          }
          setMessageIsError(true)
          setMessage(error.message)
        }
      } finally {
        // Finish loading only if this request is still active.
        if (!signal?.aborted) {
          setLoading(false)
        }
      }
    },
    [cancelProfileRequest, loadProfileTasks]
  )

  // Reload membership data when the active project changes.
  useEffect(() => {
    mountedRef.current = true
    let controller = new AbortController()
    let refreshQueued = false
    let disposed = false

    // Coalesce synchronous project notifications into one reload.
    const onRefresh = () => {
      controller.abort()
      workspaceVersionRef.current += 1
      cancelProfileRequest()
      if (refreshQueued) return
      refreshQueued = true
      queueMicrotask(() => {
        refreshQueued = false
        if (disposed) return
        controller = new AbortController()
        loadWorkspaceMembers(controller.signal)
      })
    }

    onRefresh()
    const events = ['activeprojectchange', 'projectschange', 'storage', 'sessionchange']
    events.forEach((event) => window.addEventListener(event, onRefresh))

    return () => {
      disposed = true
      mountedRef.current = false
      workspaceVersionRef.current += 1
      controller.abort()
      cancelProfileRequest()
      events.forEach((event) => window.removeEventListener(event, onRefresh))
    }
  }, [loadWorkspaceMembers, cancelProfileRequest])

  // Remove the invitation token after reading it into state.
  useEffect(() => {
    if (parseInvitationLink(window.location.href)) {
      clearInvitationUrl()
    }
  }, [])

  // Opens the member profile Activity.jsx's avatar link flagged (see
  // utils/memberLinks.js's openMemberProfile) once this project's own
  // members have actually loaded — mirrors KanbanPage.jsx reading
  // kanban_pending_open_task once its tasks load. The project is already
  // switched (openMemberProfile calls recordProjectVisit before changing
  // the hash), so by the time `members` is populated here it's the right
  // project's list to search. handleViewProfile itself enforces
  // view_members, so an unauthorised deep link silently does nothing.
  useEffect(() => {
    if (loading) return

    let pendingId
    try {
      pendingId = sessionStorage.getItem(PENDING_OPEN_MEMBER_KEY)
    } catch {
      return
    }
    if (!pendingId) return

    try {
      sessionStorage.removeItem(PENDING_OPEN_MEMBER_KEY)
    } catch {
      // ignore storage errors — flag just won't get cleared
    }

    const match = members.find((member) => member.id === pendingId)
    if (match) handleViewProfile(match)
    // handleViewProfile is recreated every render; listing it would re-run this effect each
    // time. The sessionStorage flag is cleared above, so this should only fire after load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, members])

  // SPRINT 3 - Role-based access control.
  function hasPermission(permission) {
    return (
      !loading &&
      Boolean(currentMember) &&
      permissions.includes(permission)
    )
  }

  const currentUserRole = currentMember?.role || ''

  // Only Owners and authorised Project Managers can invite.
  const canInviteMembers =
    hasPermission('invite_members') &&
    (
      currentUserRole === 'Owner' ||
      currentUserRole === 'Project Manager'
    )

  // Owners can assign any supported role.
  // Project Managers can only assign manageable roles.
  const allowedInviteRoles = !canInviteMembers
    ? []
    : currentUserRole === 'Owner'
      ? assignableRoles
      : manageableRoles

  // Determine which roles can be assigned during role editing.
  const allowedChangeRoles = !hasPermission('change_roles')
    ? []
    : currentUserRole === 'Owner'
      ? assignableRoles
      : currentUserRole === 'Project Manager'
        ? manageableRoles
        : []

  // Check whether the target member is the signed-in user.
  function isCurrentMember(member) {
    if (!member || !currentMember) return false

    const sameId =
      Boolean(member.id && currentMember.id) &&
      member.id === currentMember.id

    const sameEmail =
      Boolean(member.email && currentMember.email) &&
      member.email.toLowerCase() ===
        currentMember.email.toLowerCase()

    return sameId || sameEmail
  }

  // SPRINT 3 - Check whether a member's role can be changed.
  function canChangeMemberRole(member) {
    if (
      !member ||
      !hasPermission('change_roles') ||
      member.role === 'Owner' ||
      isCurrentMember(member)
    ) {
      return false
    }

    // Owners can manage other project members.
    if (currentUserRole === 'Owner') {
      return true
    }

    // Project Managers cannot edit other Project Managers.
    if (currentUserRole === 'Project Manager') {
      return manageableRoles.includes(member.role)
    }

    return false
  }

  // SPRINT 3 - Check whether a member can be removed.
  function canRemoveProjectMember(member) {
    if (
      !member ||
      !hasPermission('remove_members') ||
      member.role === 'Owner' ||
      isCurrentMember(member)
    ) {
      return false
    }

    // Owners can remove other project members.
    if (currentUserRole === 'Owner') {
      return true
    }

    // Project Managers can remove manageable roles only.
    if (currentUserRole === 'Project Manager') {
      return manageableRoles.includes(member.role)
    }

    return false
  }

  // Check whether an invitation is still active.
  function isActiveInvitation(invitation) {
    if (
      invitation.status === 'expired' ||
      !invitation.expiresAt
    ) {
      return false
    }

    const expiryTime = new Date(
      invitation.expiresAt
    ).getTime()

    return (
      Number.isFinite(expiryTime) &&
      expiryTime > Date.now()
    )
  }

  // Find the member selected for the profile view.
  const selectedMember = members.find(
    (member) => member.id === selectedMemberId
  )

  // Search without requiring matching capitalisation.
  const search = searchTerm.trim().toLowerCase()

  // Filter members by name, username or email.
  const filteredMembers = members.filter(
    (member) =>
      member.name.toLowerCase().includes(search) ||
      member.username.toLowerCase().includes(search) ||
      member.email.toLowerCase().includes(search)
  )

  // SPRINT 6 - Open the profile and cancel any previous task request.
  function handleViewProfile(member) {
    if (!hasPermission('view_members')) return

    profileSelectionRef.current = member.id
    setSelectedMemberId(member.id)
    void loadProfileTasks(projectId, member.id, hasPermission('view_tasks'))
  }

  // Returning to the table invalidates pending task responses.
  function handleCloseProfile() {
    cancelProfileRequest()
    profileSelectionRef.current = null
    setSelectedMemberId(null)
    setProfileTasks([])
    setProfileTasksWarning('')
    setProfileTasksLoading(false)
  }

  // Open the invitation form for authorised members.
  function openInviteModal() {
    if (
      !canInviteMembers ||
      allowedInviteRoles.length === 0
    ) {
      return
    }

    setInviteError('')
    setMessage('')
    setMessageIsError(false)
    setGeneratedInvitation(null)
    setCopyMessage('')
    setIsInviteOpen(true)
  }

  // SPRINT 3 - Create a secure project invitation.
  async function handleInvite(invitation) {
    // Prevent repeated submissions while saving.
    if (saving) return

    const email = invitation.email.trim().toLowerCase()

    // Check permission before sending the request.
    if (!canInviteMembers) {
      setInviteError(
        'You do not have permission to invite members.'
      )

      return
    }

    if (!email) {
      setInviteError('Please enter an email address.')
      return
    }

    // Prevent users from assigning unauthorised roles.
    if (!allowedInviteRoles.includes(invitation.role)) {
      setInviteError('You cannot assign this role.')
      return
    }

    // Do not invite an existing project member.
    if (
      members.some(
        (member) =>
          member.email.toLowerCase() === email
      )
    ) {
      setInviteError(
        'This email is already a project member.'
      )

      return
    }

    // Prevent duplicate active invitations.
    if (
      pendingInvitations.some(
        (item) =>
          item.email?.toLowerCase() === email &&
          isActiveInvitation(item)
      )
    ) {
      setInviteError(
        'This email already has an active invitation.'
      )

      return
    }

    const operation = beginMembershipWrite()
    if (!operation) return

    try {
      // The backend generates the secure invitation token.
      const { data: result } = await inviteMember(projectId, {
        email,
        role: invitation.role.toLowerCase(),
      })

      if (!isCurrentWrite(operation)) return

      // A token and project ID are required to build the link.
      if (!result?.token || !result?.projectId) {
        throw new Error(
          'The server did not return a secure invitation token.'
        )
      }

      // Replace an older invitation for the same email.
      setPendingInvitations((previous) => [
        ...previous.filter(
          (item) =>
            item.email?.toLowerCase() !== email
        ),
        {
          email: result.email,
          role: result.role,
          expiresAt: result.expiresAt,
          status: 'pending',
        },
      ])

      // Keep the private invitation link in temporary state.
      setGeneratedInvitation({
        email: result.email,
        role: displayRole(result.role),
        projectId: result.projectId,
        expiresAt: result.expiresAt,
        reissued: result.reissued,
        link: createInvitationLink(result),
      })

      // Close the form and display the generated invitation.
      setCopyMessage('')
      setInviteError('')
      setIsInviteOpen(false)
    } catch (error) {
      if (!isCurrentWrite(operation)) return
      setInviteError(error.message)
    } finally {
      finishMembershipWrite(operation)
    }
  }

  // Copy the generated invitation link to the clipboard.
  async function copyInvitationLink() {
    if (!generatedInvitation?.link) return
    const version = workspaceVersionRef.current

    try {
      await navigator.clipboard.writeText(
        generatedInvitation.link
      )

      if (mountedRef.current && version === workspaceVersionRef.current) {
        setCopyMessage('Invitation link copied.')
      }
    } catch {
      if (!mountedRef.current || version !== workspaceVersionRef.current) return
      // Allow manual copying if clipboard access is blocked.
      setCopyMessage(
        'Could not copy automatically. Select and copy the link manually.'
      )
    }
  }

  // SPRINT 3 - Accept a private project invitation.
  async function handleAcceptInvitation(event) {
    event.preventDefault()

    if (accepting) return

    setAcceptError('')
    setAcceptSuccess('')

    // Validate the link format before contacting the backend.
    const invitation = parseInvitationLink(acceptLink)

    if (!invitation) {
      setAcceptError(
        'Please enter a valid Kardex invitation link.'
      )

      return
    }

    setAccepting(true)

    try {
      const result = await acceptProjectInvitation(
        invitation
      )

      // Select the project the user has just joined.
      try {
        localStorage.setItem(
          'activeProjectId',
          result.projectId
        )

        localStorage.setItem(
          'activeProjectName',
          result.projectName
        )
      } catch {
        // Membership can still succeed without browser storage.
      }

      // Clear invitation information after acceptance.
      setAcceptLink('')
      setAcceptError('')
      setIsAcceptOpen(false)
      clearInvitationUrl()

      setAcceptSuccess(
        `You have successfully joined ${result.projectName} as ${displayRole(
          result.role
        )}.`
      )

      // Notify other pages that project membership has changed.
      window.dispatchEvent(
        new Event('projectschange')
      )

      window.dispatchEvent(
        new Event('activeprojectchange')
      )
    } catch (error) {
      setAcceptError(error.message)
    } finally {
      setAccepting(false)
    }
  }

  // Open the role editing dialog.
  function openChangeRole(member) {
    if (
      !canChangeMemberRole(member) ||
      allowedChangeRoles.length === 0
    ) {
      return
    }

    setMemberToEdit(member)
    setRoleError('')

    // Select the current role if it is still assignable.
    setNewRole(
      allowedChangeRoles.includes(member.role)
        ? member.role
        : allowedChangeRoles[0]
    )

    setMessage('')
    setMessageIsError(false)
  }

  // SPRINT 3 - Save the selected member's new role.
  async function saveRoleChange() {
    // Recheck permissions and the selected role before saving.
    if (
      !memberToEdit ||
      saving ||
      !canChangeMemberRole(memberToEdit) ||
      !allowedChangeRoles.includes(newRole) ||
      newRole === memberToEdit.role
    ) {
      return
    }

    setRoleError('')
    const operation = beginMembershipWrite()
    if (!operation) return

    try {
      const { data: updated } = await changeMemberRole(
        projectId, memberToEdit.id, newRole.toLowerCase()
      )

      if (!isCurrentWrite(operation)) return

      // Update the member record without reloading the page.
      setMembers((previous) =>
        previous.map((member) =>
          member.id === memberToEdit.id
            ? formatMember(updated)
            : member
        )
      )

      setMessageIsError(false)
      setMessage(
        `${memberToEdit.name}'s role was changed to ${newRole}.`
      )

      setMemberToEdit(null)
    } catch (error) {
      if (!isCurrentWrite(operation)) return
      setRoleError(error.message)
    } finally {
      finishMembershipWrite(operation)
    }
  }

  // Open the removal confirmation dialog.
  function openRemoveConfirmation(member) {
    if (!canRemoveProjectMember(member)) return

    setMemberToRemove(member)
    setMessage('')
    setMessageIsError(false)
  }

  // SPRINT 3 - Remove a member from the selected project.
  async function confirmRemoveMember() {
    // Check permission again before deleting the membership.
    if (
      !memberToRemove ||
      saving ||
      !canRemoveProjectMember(memberToRemove)
    ) {
      return
    }

    const operation = beginMembershipWrite()
    if (!operation) return

    try {
      await removeMember(projectId, memberToRemove.id)

      if (!isCurrentWrite(operation)) return

      // Remove the deleted member from the displayed table.
      setMembers((previous) =>
        previous.filter(
          (member) =>
            member.id !== memberToRemove.id
        )
      )

      setMessageIsError(false)
      setMessage(
        `${memberToRemove.name} was removed from the project.`
      )

      setMemberToRemove(null)
    } catch (error) {
      if (!isCurrentWrite(operation)) return
      setMemberToRemove(null)
      setMessageIsError(true)
      setMessage(error.message)
    } finally {
      finishMembershipWrite(operation)
    }
  }

  // Display the selected member's profile instead of the table.
  if (
    selectedMember &&
    hasPermission('view_members')
  ) {
    return (
      <MemberProfile
        member={selectedMember}
        tasks={profileTasks}
        projectName={projectName}
        tasksWarning={profileTasksWarning}
        tasksLoading={profileTasksLoading}
        onBack={handleCloseProfile}
        onOpenTask={hasPermission('view_tasks') ? (taskId) => {
          if (!projectId || !taskId) return
          try {
            localStorage.setItem('activeProjectId', String(projectId))
            localStorage.setItem('activeProjectName', projectName)
            sessionStorage.setItem('kanban_pending_open_task', String(taskId))
            window.location.hash = '#kanban?view=board'
          } catch {
            window.alert('Unable to open this task. Please open the Kanban board manually.')
          }
        } : undefined}
      />
    )
  }

  return (
    <div className="members-page">
      <div className="members-container">

        {/* Existing Members page header */}
        <div className="members-header">
          <div className="members-header-text">

            {/* Navigation between project pages */}
            <Breadcrumb
              trail={[
                { label: 'Home', onClick: () => { window.location.hash = 'home' } },
                { label: 'Projects', onClick: () => { window.location.hash = 'projects' } },
                { label: projectName, onClick: () => { window.location.hash = 'kanban' } },
                { label: 'Members' },
              ]}
            />

            {/* Page title and total project members */}
            <div className="members-title-row">
              <h1 className="members-heading">
                Members
              </h1>

              <span className="members-count-badge">
                {members.length}{' '}
                {members.length === 1
                  ? 'member'
                  : 'members'}
              </span>
            </div>

            <p className="members-description">
              Manage who can access this project.
            </p>
          </div>

          {/* Member search and invitation controls */}
          <div className="members-controls">
            <div className="members-search">
              <svg
                aria-hidden="true"
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>

              <input
                type="search"
                id="member-search"
                name="member-search"
                aria-label="Search project members"
                placeholder="Search members..."
                value={searchTerm}
                onChange={(event) =>
                  setSearchTerm(event.target.value)
                }
              />
            </div>

            {/* SPRINT 3 - Restrict the invitation button */}
            {canInviteMembers &&
              allowedInviteRoles.length > 0 && (
                <button
                  type="button"
                  onClick={openInviteModal}
                  className="members-invite-button"
                >
                  <span aria-hidden="true">+</span>
                  Invite member
                </button>
              )}
          </div>
        </div>

        {/* Feedback from membership operations */}
        {message && (
          <div
            role={messageIsError ? 'alert' : 'status'}
            className={
              messageIsError
                ? 'members-feedback members-feedback--error'
                : 'members-feedback'
            }
          >
            <p>{message}</p>

            <button
              type="button"
              onClick={() => {
                setMessage('')
                setMessageIsError(false)
              }}
              aria-label="Dismiss message"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              ✕
            </button>
          </div>
        )}

        {/* Confirmation after accepting an invitation */}
        {acceptSuccess && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] p-4 text-sm text-[var(--accent)]"
          >
            <p>{acceptSuccess}</p>

            <button
              type="button"
              onClick={() => setAcceptSuccess('')}
              aria-label="Dismiss invitation message"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              ✕
            </button>
          </div>
        )}

        {/* Display a loading message during API requests */}
        {loading && (
          <p role="status">
            Loading members...
          </p>
        )}

        {/* SPRINT 3 - Display members with permitted actions */}
        {!loading &&
          hasPermission('view_members') && (
            <section
              aria-label="Project members"
              className="members-table-section"
            >
              <MembersTable
                members={filteredMembers}
                canChangeRole={canChangeMemberRole}
                canRemoveMember={canRemoveProjectMember}
                onViewProfile={handleViewProfile}
                onChangeRole={openChangeRole}
                onRemoveMember={openRemoveConfirmation}
              />
            </section>
          )}

        {/* Pending invitations are visible to authorised users */}
        {!loading && canInviteMembers && (
          <PendingInvitations
            invitations={pendingInvitations}
            displayRole={displayRole}
            formatDate={formatDate}
            isActiveInvitation={isActiveInvitation}
          />
        )}
      </div>

      {/* SPRINT 3 - Invite a new project member */}
      {isInviteOpen && canInviteMembers && (
        <InviteMemberModal
          onClose={() => {
            setIsInviteOpen(false)
            setInviteError('')
          }}
          onInvite={handleInvite}
          error={inviteError}
          allowedRoles={allowedInviteRoles}
          saving={saving}
        />
      )}

      {/* Display the generated private invitation link */}
      {generatedInvitation &&
        canInviteMembers &&
        generatedInvitation.projectId === projectId && (
          <InvitationCreatedModal
            generatedInvitation={generatedInvitation}
            formatDate={formatDate}
            copyMessage={copyMessage}
            copyInvitationLink={copyInvitationLink}
            setGeneratedInvitation={setGeneratedInvitation}
            setCopyMessage={setCopyMessage}
          />
        )}

      {/* Accept an invitation opened through a private link */}
      {isAcceptOpen && (
        <AcceptInvitationModal
          handleAcceptInvitation={handleAcceptInvitation}
          acceptLink={acceptLink}
          setAcceptLink={setAcceptLink}
          setAcceptError={setAcceptError}
          acceptError={acceptError}
          accepting={accepting}
          setIsAcceptOpen={setIsAcceptOpen}
          clearInvitationUrl={clearInvitationUrl}
        />
      )}

      {/* SPRINT 3 - Edit an existing member's role */}
      {memberToEdit &&
        canChangeMemberRole(memberToEdit) && (
          <ChangeRoleModal
            memberToEdit={memberToEdit}
            newRole={newRole}
            setNewRole={setNewRole}
            setMemberToEdit={setMemberToEdit}
            saveRoleChange={saveRoleChange}
            saving={saving}
            canChangeMemberRole={canChangeMemberRole}
            assignableRoles={allowedChangeRoles}
            error={roleError}
          />
        )}

      {/* SPRINT 3 - Confirm member removal */}
      {memberToRemove &&
        canRemoveProjectMember(memberToRemove) && (
          <RemoveMemberModal
            memberToRemove={memberToRemove}
            setMemberToRemove={setMemberToRemove}
            confirmRemoveMember={confirmRemoveMember}
            saving={saving}
            canRemoveProjectMember={canRemoveProjectMember}
          />
        )}
    </div>
  )
}

export default Members