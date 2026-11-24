import TaskWorkspace from "../components/TaskWorkspace";
import { getSession } from "../api/auth";

// "#tasksitems?mine=1" (the dashboard's "My tasks" stat card — see
// StatCardsRow.jsx) pre-applies an Assignee filter token for the signed-in
// user, the same defaultTokens mechanism TasksDue.jsx uses for its static
// "Due & overdue" token. Without ?mine=1 (or without a signed-in email), no
// tokens are pre-applied and the page behaves as before.
function myAssigneeToken() {
    const hash = window.location.hash || "";
    const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    if (new URLSearchParams(query).get("mine") !== "1") return [];
    const email = getSession()?.user?.email;
    if (!email) return [];
    return [{ id: "mine-assignee", key: "Assignee", op: "=", value: email, initials: null }];
}

// Served data endpoint: GET http://localhost:5001/TasksItems
// Linked from the dashboard's "My tasks" stat card (StatCardsRow.jsx).
function TasksItems() {
    return (
        <TaskWorkspace
            defaultTab="open"
            defaultSort="created"
            defaultSortDir="desc"
            defaultTokens={myAssigneeToken()}
            pageTitle="My tasks"
            pageCrumb="My tasks"
            pageSubtitle="Open work items, scoped filters, and task tracking across your workspace."
            endpoint="GET /TasksItems"
        />
    );
}

export default TasksItems;