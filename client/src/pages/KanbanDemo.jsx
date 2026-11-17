import KanbanPage from './KanbanPage.jsx';
import { demoMembers, demoProject } from '../utils/kanban.js';

// Temporary project identity until the team shell supplies the selected project.
// Tasks and deliverables are loaded from the API by KanbanPage.
const project = demoProject();
const members = demoMembers();

export default function KanbanDemo() {
  return <KanbanPage projectId={project.id} projectName={project.name} members={members} />;
}
