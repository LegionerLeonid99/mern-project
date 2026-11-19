// client/src/pages/ProjectBoard.jsx
// Shows the Kanban board for the project chosen on the Projects page.
// This file only passes the project's id, name and members to the KanbanPage.
// If the props change, this is the only file that needs updating.

import KanbanPage from './KanbanPage';

// The board wants members as { id, name }. Projects store { name, email, role }, so the email is the id.
const toBoardMembers = (members) => members.map((member) => ({ id: member.email, name: member.name }));

export default function ProjectBoard({ project, onBack }) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="min-h-9 self-start text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        Back to Projects
      </button>
      <KanbanPage
        projectId={project.id}
        projectName={project.name}
        members={toBoardMembers(project.members)}
      />
    </div>
  );
}