// Placeholder page — real content will replace this block.
// Served data endpoint: GET http://localhost:5001/TasksDone
function TasksDone() {
    return (
        <section className="w-full max-w-2xl text-left">
            <h1 className="text-3xl font-medium text-[var(--text-h)]">Tasks Done</h1>
            <p className="mt-2 text-[var(--text)]">
                Placeholder page for <code>client/src/pages/TasksDone.jsx</code>.
                The matching Express route is <code>GET /TasksDone</code>.
            </p>
            <p
                role="status"
                className="mt-3 inline-flex items-center gap-2 rounded-sm border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-sm text-[var(--text-h)]"
            >
                <span aria-hidden="true">✓</span>
                This page is a placeholder — no completed tasks yet.
            </p>
        </section>
    );
}

export default TasksDone;
