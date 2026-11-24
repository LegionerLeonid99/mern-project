/**
 * @file client/src/pages/TasksItems.jsx
 * @description "My tasks" page (hash route `#tasksitems`). A Week-1 placeholder page that renders the TaskWorkspace component pre-configured for open tasks assigned to the current user. Linked from the dashboard's "My tasks" stat card (StatCardsRow.jsx). No default filters; sorts by creation date descending (newest first).
 *
 * Fits in app: Hash route `#tasksitems` (Dashboard menu → Tasks Items). Renders `TaskWorkspace` from `../components/TaskWorkspace` with props: `defaultTab="open"`, `defaultSort="created"`, `defaultSortDir="desc"`, `defaultTokens=[]`, `pageTitle="My tasks"`, `pageCrumb="My tasks"`, `pageSubtitle="Open work items, scoped filters, and task tracking across your workspace."`, `endpoint="GET /TasksItems"`. The actual data fetching and UI live in TaskWorkspace; this page only provides configuration.
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-14 (origin branch BigD-Week1, commit "feat: initialise Kanban board SPA client and Express server with UI components and pages")
 * Contributors:
 *   - c24059454 (3 commits)
 *   - c24059454 (1 commit)
 *   - Laurat Koki (1 commit)
 * Commit history:
 *   2026-11-20 c24059454: Merge origin/UserDashboardSprint2-Laurat into Daniil-Sprint2
 *   2026-11-20 Laurat Koki: Link the My tasks card to real task counts via a new /api/dashboard/my-tasks endpoint, and fix projectRoutes never being mounted
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *   2026-11-17 c24059454: feat: add TaskWorkspace component and integrate into task pages
 *   2026-11-14 c24059454: feat: initialise Kanban board SPA client and Express server with UI components and pages
 */

import TaskWorkspace from "../components/TaskWorkspace";

/**
 * No default filter tokens — users start with an unfiltered view of their open tasks.
 * TaskWorkspace will apply user-scoping internally (via API query params).
 */
const defaultTokens = [];

/**
 * TasksItems page component.
 * Configures TaskWorkspace for viewing the current user's open tasks.
 * - defaultTab="open": shows the "Open" tab by default.
 * - defaultSort="created": sorts by creation timestamp.
 * - defaultSortDir="desc": newest tasks first.
 * - defaultTokens=[]: no pre-applied filters; TaskWorkspace handles user-scoping.
 * - pageTitle/pageCrumb/pageSubtitle: UI labels for header and breadcrumb.
 * - endpoint="GET /TasksItems": documents the server page route that serves this view.
 * - Linked from the dashboard's "My tasks" stat card (StatCardsRow.jsx) which fetches counts from /api/dashboard/my-tasks.
 */
function TasksItems() {
    return (
        <TaskWorkspace
            defaultTab="open"
            defaultSort="created"
            defaultSortDir="desc"
            defaultTokens={defaultTokens}
            pageTitle="My tasks"
            pageCrumb="My tasks"
            pageSubtitle="Open work items, scoped filters, and task tracking across your workspace."
            endpoint="GET /TasksItems"
        />
    );
}

export default TasksItems;