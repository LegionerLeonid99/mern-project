import TaskWorkspace from "../components/TaskWorkspace";

// Served data endpoint: GET http://localhost:5001/TasksDone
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
