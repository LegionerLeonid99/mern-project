import TaskWorkspace from "../components/TaskWorkspace";
import { getSession } from "../api/auth";

// The dashboard's "Due this week" and "Overdue" stat cards (StatCardsRow.jsx)
// link here as "#tasksdue?mine=1&due=soon" and "#tasksdue?mine=1&due=overdue"
// respectively, so each opens showing only its own bucket rather than both
// combined. "due=soon" selects the "Due this week" Due-token value (today +
// the next 7 days, no overdue items); "due=overdue" selects "Overdue"; any
// other/missing value keeps the original "Due & overdue" (both combined) —
// what the sidebar's plain "Calendar" link (no query params) still shows.
// "?mine=1" ANDs an Assignee token for the signed-in user on top of whichever
// Due token is picked (TaskWorkspace ANDs defaultTokens together).
function buildDefaultTokens() {
    const hash = window.location.hash || "";
    const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    const params = new URLSearchParams(query);

    const due = params.get("due");
    const dueValue = due === "soon" ? "Due this week" : due === "overdue" ? "Overdue" : "Due & overdue";
    const tokens = [{ id: "due-upcoming", key: "Due", op: "=", value: dueValue, initials: null }];

    if (params.get("mine") !== "1") return tokens;
    const email = getSession()?.user?.email;
    if (!email) return tokens;
    return [...tokens, { id: "mine-assignee", key: "Assignee", op: "=", value: email, initials: null }];
}

// Served data endpoint: GET http://localhost:5001/TasksDue
function TasksDue() {
    return (
        <TaskWorkspace
            defaultTab="open"
            defaultSort="due"
            defaultSortDir="asc"
            defaultTokens={buildDefaultTokens()}
            pageTitle="Tasks Due"
            pageCrumb="Tasks Due"
            pageSubtitle="Scheduled deadlines, tasks due this week, and overdue items requiring attention."
            endpoint="GET /TasksDue"
        />
    );
}

export default TasksDue;