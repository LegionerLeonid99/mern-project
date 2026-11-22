// client/src/pages/ProjectBoard.jsx
// Shows the Kanban board (built by Fontaine) for the project chosen on the Projects page.
// This file only passes the project's id, name and members to her KanbanPage.
// If her props change, this is the only file that needs updating.

import Breadcrumb from '../components/Breadcrumb';
import KanbanPage from './KanbanPage';

// The board wants members as { id, name }. Projects store { name, email, role }, so the email is the id.
const toBoardMembers = (members) => members.map((member) => ({ id: member.email, name: member.name }));

const goHome = () => {
  window.location.hash = '#home';
};

export default function ProjectBoard({ project, onBack }) {
  return (
    <div className="flex w-full min-w-0 flex-col">
      {/* px-6 lines the breadcrumb up with her board, which has its own 24px padding.
          -mb-3 takes back some space, because that padding already sits above her title. */}
      <div className="-mb-3 px-6">
        <Breadcrumb
          trail={[
            { label: 'Home', onClick: goHome },
            { label: 'Projects', onClick: onBack },
            { label: project.name },
            { label: 'Kanban Board' },
          ]}
        />
      </div>
      <KanbanPage
        projectId={project.id}
        projectName={project.name}
        members={toBoardMembers(project.members)}
      />
    </div>
  );
}