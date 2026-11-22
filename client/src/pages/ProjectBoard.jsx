/**
 * client/src/pages/ProjectBoard.jsx
 * Thin wrapper that shows the Kanban board for a specific project (selected from
 * the Projects page). Renders a Breadcrumb trail and delegates to KanbanPage.
 *
 * Hash route: nested under `#projects` → project click → `#kanban` (project-scoped).
 * Consumes: Breadcrumb, KanbanPage.
 * Props: project { id, name, members[] }, onBack() returns to Projects page.
 * Transforms project.members[{name,email,role}] → [{id:email, name}] for KanbanPage.
 *
 * Authorship (from git history across all team branches):
 * Created by Gustas Jarusevicius on 2026-11-19 (origin branch ProjectsSprint2-Gustas, commit "feat(projects): open a project's Kanban board from the Projects page (also swaps nested main for div)")
 * Contributors:
 *   - Gustas Jarusevicius: 3 commits
 */
// client/src/pages/ProjectBoard.jsx
// Shows the Kanban board (built by Fontaine) for the project chosen on the Projects page.
// This file only passes the project's id, name and members to her KanbanPage.
// If her props change, this is the only file that needs updating.

import Breadcrumb from '../components/Breadcrumb';
import KanbanPage from './KanbanPage';

// The board wants members as { id, name }. Projects store { name, email, role }, so the email is the id.
const toBoardMembers = (members) => members.map((member) => ({ id: member.email, name: member.name }));

export default function ProjectBoard({ project, onBack }) {
  return (
    <div className="flex w-full min-w-0 flex-col">
      {/* Breadcrumb container: -mb-3 pulls it up to align with KanbanPage's internal padding,
          px-6 matches KanbanPage's 24px horizontal gutter. */}
      <div className="-mb-3 px-6">
        <Breadcrumb
          trail={[
            { label: 'Projects', onClick: onBack },
            { label: project.name },
            { label: 'Kanban Board' },
          ]}
        />
      </div>
      {/* KanbanPage receives project identity and transformed members array. */}
      <KanbanPage
        projectId={project.id}
        projectName={project.name}
        members={toBoardMembers(project.members)}
      />
    </div>
  );
}