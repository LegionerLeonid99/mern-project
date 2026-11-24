/**
 * client/src/pages/Home.jsx
 * The #home route — the user dashboard. Mounts MainContent which renders
 * hardcoded dashboard widgets (tasks, projects, activity, invitations).
 * No server GET /Home route exists yet; data is static inside dashboard components.
 * Pattern matches TasksItems/TasksDone/TasksDue pages wrapping TaskWorkspace.
 *
 * Hash route: `#home` (Dashboard menu item when no project selected).
 * Consumes: MainContent from dashboard components.
 *
 * Authorship (from git history across all team branches):
 * Created by Laurat Koki on 2026-11-18 (origin branch UserDashboardSprint2-Laurat, commit "Add the Home page that mounts the dashboard at the hash route")
 * Contributors:
 *   - Laurat Koki: 1 commit
 */
import MainContent from '../components/dashboard/MainContent';

// The #home route — the user dashboard. Data shown here (tasks, projects,
// activity, invitations) is still hardcoded inside the dashboard components
// themselves (see AGENTS.md); there's no GET /Home server route yet, so
// this page is just a thin mount point, same pattern as TasksItems.jsx /
// TasksDone.jsx / TasksDue.jsx wrapping TaskWorkspace.
function Home() {
  return <MainContent />;
}

export default Home;