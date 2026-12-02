// client/src/pages/ProjectBoard.jsx
// Shows the Kanban board (built by Fontaine) for the project chosen on the Projects page.
// This file only passes the project's id, name and members to her KanbanPage.
// If her props change, this is the only file that needs updating.

// SPRINT 3 - Also passes the authenticated user's project
// role and permissions to support frontend RBAC.

import KanbanPage from './KanbanPage';

// The board wants members as { id, name }.

// SPRINT 3 - Use the registered user's ID instead of their email.
// This ensures task assignments match the authenticated user
// and the backend can correctly enforce role-based permissions.

// SPRINT 3 - Only registered project members can be assigned tasks.
const toBoardMembers = (members = []) =>
  members
    .filter((member) => member.userId)
    .map((member) => ({
      id: String(member.userId),
      userId: String(member.userId),
      name: member.name,
      email: member.email,
      role: member.role,
    }));

export default function ProjectBoard({ project, onBack }) {
  // SPRINT 3 - Use permissions supplied by the backend.
  // Missing permissions default to an empty array rather
  // than giving users unrestricted access.
  const permissions = Array.isArray(project.permissions)
    ? project.permissions
    : [];

  // SPRINT 3 - Obtain the current user's project-specific role.
  const currentUserRole = project.currentUserRole || '';

  return (
    // The board's own header draws the Home / Projects / <name> breadcrumb
    // (showBreadcrumb), so it sits in the same column as the title and role
    // badge. Its "Projects" link is a plain #projects href, which wouldn't
    // close this inline board (the hash is already #projects), so intercept it.
    <div
      className="flex w-full min-w-0 flex-col"
      onClick={(event) => {
        const link = event.target instanceof Element ? event.target.closest('nav[aria-label="Kanban breadcrumb"] a[href="#projects"]') : null;
        if (!link) return;
        event.preventDefault();
        onBack();
      }}
    >
      {/* SPRINT 3 - Pass role and permissions to the Kanban board. */}
      <KanbanPage
        projectId={project.id}
        projectName={project.name}
        members={toBoardMembers(project.members)}
        permissions={permissions}
        currentUserRole={currentUserRole}
        githubRepo={project.githubRepo || null}
        showBreadcrumb
      />
    </div>
  );
}