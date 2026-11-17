import TaskWorkspace from "../components/TaskWorkspace";

const defaultTokens = [
    { id: "assignee-daniil", key: "Assignee", op: "=", value: "Daniil Osadcenco", initials: "DO" },
];

// Served data endpoint: GET http://localhost:5001/TasksItems
function TasksItems() {
    return (
        <TaskWorkspace
            defaultTab="open"
            defaultSort="created"
            defaultSortDir="desc"
            defaultTokens={defaultTokens}
            pageTitle="Work items"
            pageCrumb="Work items"
            pageSubtitle="Open work items, scoped filters, and task tracking across your workspace."
            endpoint="GET /TasksItems"
        />
    );
}

export default TasksItems;
