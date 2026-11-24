/**
 * @file client/src/pages/TasksDone.jsx
 * @description "Tasks Done" page (hash route `#tasksdone`). A Week-1 placeholder page that renders the TaskWorkspace component pre-configured for completed/closed tasks. Shows task history across projects with default sorting by updated date descending. The actual data fetching, filtering, sorting, and UI live in TaskWorkspace; this page only provides configuration props.
 *
 * Fits in app: Hash route `#tasksdone` (Dashboard menu → Tasks Done). Renders `TaskWorkspace` from `../components/TaskWorkspace` with props: `defaultTab="closed"` (shows Closed tab), `defaultSort="updated"` (sort by last updated timestamp), `defaultSortDir="desc"` (newest updated first), `defaultTokens=[]` (no pre-applied filters), `pageTitle="Tasks Done"`, `pageCrumb="Tasks Done"`, `pageSubtitle="Completed work items and closed task history across your projects."`, `endpoint="GET /TasksDone"` (documents the server page route that serves this view; TaskWorkspace fetches data via its own API calls).
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-14 (origin branch BigD-Week1, commit "feat: initialise Kanban board SPA client and Express server with UI components and pages")
 * Contributors:
 *   - c24059454 (2 commits)
 * Commit history:
 *   2026-11-17 c24059454: feat: add TaskWorkspace component and integrate into task pages
 *   2026-11-14 c24059454: feat: initialise Kanban board SPA client and Express server with UI components and pages
 */

import TaskWorkspace from "../components/TaskWorkspace";

/**
 * TasksDone page component.
 * Configures TaskWorkspace for viewing completed tasks.
 * - defaultTab="closed": shows the "Closed" tab by default.
 * - defaultSort="updated": sorts by last updated timestamp.
 * - defaultSortDir="desc": newest updated first.
 * - defaultTokens=[]: no pre-applied filters.
 * - pageTitle/pageCrumb/pageSubtitle: UI labels for header and breadcrumb.
 * - endpoint="GET /TasksDone": documents the server page route that serves this view (Express serves page HTML at this route; TaskWorkspace fetches data via its own API calls).
 */
function TasksDone() {
    return (
        <TaskWorkspace
            defaultTab="closed"
            defaultSort="updated"
            defaultSortDir="desc"
            defaultTokens={[]}
            pageTitle="Tasks Done"
            pageCrumb="Tasks Done"
            pageSubtitle="Completed work items and closed task history across your projects."
            endpoint="GET /TasksDone"
        />
    );
}

export default TasksDone;