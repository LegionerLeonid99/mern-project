import { useEffect, useState } from "react";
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

// The page heading/breadcrumb track whichever "Due" filter is actually
// active right now (TaskWorkspace's own `tokens` state — see its
// deriveTitle prop), not just whatever the hash said when the page
// mounted: removing the Due filter chip in-page, or adding it back via
// "+ Filter", updates this immediately, same as the dashboard's two stat
// cards landing here with it already applied. No "Due" token at all (the
// chip was removed, or the page was reached with no due= query) is the
// plain "Tasks" view — there's no longer anything due-specific being
// shown, so naming it "Tasks Due" would be wrong either way.
function titleForTokens(tokens) {
    const dueToken = tokens.find((token) => token.key === "Due");
    if (!dueToken) return "Tasks";
    return dueToken.value === "Overdue" ? "Tasks Overdue" : "Tasks Due";
}

// Served data endpoint: GET http://localhost:5001/TasksDue
function TasksDue() {
    // App.jsx keys pages by route name alone, so navigating straight from
    // one stat card's link to the other's (both "#tasksdue", different
    // ?due=) while already on this page doesn't remount it — `key={hash}`
    // forces that remount so buildDefaultTokens() re-reads the new query
    // instead of staying on whatever it read at the first mount (same
    // pattern TasksItems.jsx uses for its own query params).
    const [hash, setHash] = useState(() => window.location.hash || "#tasksdue");

    useEffect(() => {
        const onHashChange = () => setHash(window.location.hash || "#tasksdue");
        window.addEventListener("hashchange", onHashChange);
        return () => window.removeEventListener("hashchange", onHashChange);
    }, []);

    return (
        <TaskWorkspace
            key={hash}
            defaultTab="open"
            defaultSort="due"
            defaultSortDir="asc"
            defaultTokens={buildDefaultTokens()}
            pageTitle="Tasks Due"
            pageCrumb="Tasks Due"
            deriveTitle={titleForTokens}
            pageSubtitle="Scheduled deadlines, tasks due this week, and overdue items requiring attention."
            endpoint="GET /TasksDue"
        />
    );
}

export default TasksDue;