import TaskWorkspace from "../components/TaskWorkspace";

const defaultTokens = [
    { id: "due-upcoming", key: "Due", op: "=", value: "Due & overdue", initials: null },
];

// Served data endpoint: GET http://localhost:5001/TasksDue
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
