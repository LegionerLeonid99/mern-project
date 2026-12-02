import { useEffect, useState } from "react";
import TaskWorkspace from "../components/TaskWorkspace";
import { getSession } from "../api/auth";

// "#tasksitems?mine=1" (the dashboard's "My tasks" stat card or project sidebar
// "My Tasks") pre-applies an Assignee filter token for the signed-in user;
// "&project=<name>" pre-applies a Project filter token for the active project;
// "&hasContext=1" (the AI Context panel's "View all" link) pre-applies an
// "AI context" = "Logged" token, so that link lands on only the tasks that
// actually have a prompt logged, not every one of the user's open tasks.
// Without those query params, no tokens are pre-applied ("Tasks" view).
function buildDefaultTokens() {
    const hash = window.location.hash || "";
    const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    const params = new URLSearchParams(query);
    const tokens = [];
    if (params.get("mine") === "1") {
        const email = getSession()?.user?.email;
        if (email) {
            tokens.push({ id: "mine-assignee", key: "Assignee", op: "=", value: email, initials: null });
        }
    }
    const projectName = params.get("project");
    if (projectName) {
        tokens.push({ id: "project-filter", key: "Project", op: "=", value: projectName, initials: null });
    }
    if (params.get("hasContext") === "1") {
        tokens.push({ id: "ai-context-logged", key: "AI context", op: "=", value: "Logged", initials: null });
    }
    return tokens;
}

// The project sidebar's "Tasks" tab (Menu.jsx's navigateProjectItem) sends
// the same "&project=<name>" param buildDefaultTokens reads above, which
// doubles as the signal that this page was reached from inside a project
// rather than the dashboard's workspace-wide Tasks nav item — so the
// breadcrumb can read Home/Projects/ProjectName/Tasks there instead of
// just Home/Tasks.
function buildExtraCrumbs() {
    const hash = window.location.hash || "";
    const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
    const projectName = new URLSearchParams(query).get("project");
    return projectName
        ? [
              { label: "Projects", href: "#projects" },
              { label: projectName, href: "#kanban" },
          ]
        : [];
}

// Served data endpoint: GET http://localhost:5001/TasksItems
// Linked from the dashboard's "My tasks" stat card (StatCardsRow.jsx) and sidebar.
function TasksItems() {
    const [hash, setHash] = useState(() => window.location.hash || "#tasksitems");

    useEffect(() => {
        const onHashChange = () => setHash(window.location.hash || "#tasksitems");
        window.addEventListener("hashchange", onHashChange);
        return () => window.removeEventListener("hashchange", onHashChange);
    }, []);

    return (
        <TaskWorkspace
            key={hash}
            defaultTab="open"
            defaultSort="created"
            defaultSortDir="desc"
            defaultTokens={buildDefaultTokens()}
            extraCrumbs={buildExtraCrumbs()}
            pageTitle="Tasks"
            pageCrumb="Tasks"
            pageSubtitle="Open work items, scoped filters, and task tracking across your workspace."
            endpoint="GET /TasksItems"
        />
    );
}

export default TasksItems;