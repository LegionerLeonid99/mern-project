import KanbanPage from './pages/KanbanPage.jsx';
import { demoMembers, demoProject } from './utils/kanban.js';
// Standalone preview. The team project page will supply these props.
const project = demoProject();
const members = demoMembers();
export default function App() {
  return <KanbanPage projectId={project.id} projectName={project.name} members={members} initialTasks={project.tasks} initialAnchors={project.anchors}/>;
}
