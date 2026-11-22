/**
 * @file client/src/pages/TasksDue.jsx
 * @description "Tasks Due" page (hash route `#tasksdue`). A Week-1 placeholder page that renders the TaskWorkspace component pre-configured for scheduled/overdue tasks. Shows upcoming deadlines with a default "Due & overdue" filter token and sorting by due date ascending.
 *
 * Fits in app: Hash route `#tasksdue` (Dashboard menu → Calendar; also Project-scoped menu → Calendar). Renders `TaskWorkspace` from `../components/TaskWorkspace` with props: `defaultTab="open"`, `defaultSort="due"`, `defaultSortDir="asc"`, `defaultTokens=[{ id: "due-upcoming", key: "Due", op: "=", value: "Due & overdue", initials: null }]`, `pageTitle="Tasks Due"`, `pageCrumb="Tasks Due"`, `pageSubtitle="Scheduled deadlines, tasks due this week, and overdue items requiring attention."`, `endpoint="GET /TasksDue"`. The actual data fetching and UI live in TaskWorkspace; this page only provides configuration.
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
 * Default filter token applied on initial load: "Due & overdue" filter.
 * - id: unique token identifier.
 * - key: filter field key ("Due").
 * - op: operator ("=" for equality match).
 * - value: filter value ("Due & overdue" — matches TaskWorkspace's due-date bucket logic).
 * - initials: null (no user avatar initials for this filter type).
 */
const defaultTokens = [
    { id: "due-upcoming", key: "Due", op: "=", value: "Due & overdue", initials: null },
];

/**
 * TasksDue page component.
 * Configures TaskWorkspace for viewing tasks with due dates.
 * - defaultTab="open": shows the "Open" tab by default (tasks not yet done).
 * - defaultSort="due": sorts by due date.
 * - defaultSortDir="asc": earliest due dates first (overdue appear at top).
 * - defaultTokens: pre-applies the "Due & overdue" filter so users immediately see actionable deadlines.
 * - pageTitle/pageCrumb/pageSubtitle: UI labels for header and breadcrumb.
 * - endpoint="GET /TasksDue": documents the server page route that serves this view.
 */
function TasksDue() {
    return (
        <TaskWorkspace
            defaultTab="open"
            defaultSort="due"
            defaultSortDir="asc"
            defaultTokens={defaultTokens}
            pageTitle="Tasks Due"
            pageCrumb="Tasks Due"
            pageSubtitle="Scheduled deadlines, tasks due this week, and overdue items requiring attention."
            endpoint="GET /TasksDue"
        />
    );
}

export default TasksDue;