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

import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import KanbanPage from './KanbanPage';
import { authHeaders } from '../api/auth';
import { mergeAssignees, toBoardMembers } from '../utils/assignees';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5001'
).replace(/\/$/, '');

export default function ProjectBoard({ project, onBack }) {
  const [dbUsers, setDbUsers] = useState([]);

  // Load public DB users so Kanban assignee pickers reflect real accounts alongside project members.
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/api/users`, { headers: authHeaders(), signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.ok && Array.isArray(json.data)) {
          setDbUsers(json.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const members = toBoardMembers(mergeAssignees(dbUsers, [project]));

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
      {/* KanbanPage receives project identity and merged project + DB user assignees. */}
      <KanbanPage
        projectId={project.id}
        projectName={project.name}
        members={members}
      />
    </div>
  );
}