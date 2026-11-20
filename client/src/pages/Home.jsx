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