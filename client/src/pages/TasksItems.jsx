import { useState } from "react";

// Placeholder page — real content will replace this block.
// Served data endpoint: GET http://localhost:5001/TasksItems
function TasksItems() {
    const [checked, setChecked] = useState(false);

    return (
        <section className="w-full max-w-2xl text-left">
            <h1 className="text-3xl font-medium text-[var(--text-h)]">Tasks Items</h1>
            <p className="mt-2 text-[var(--text)]">
                Placeholder page for <code>client/src/pages/TasksItems.jsx</code>.
                The matching Express route is <code>GET /TasksItems</code>.
            </p>
            <label className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2 text-sm text-[var(--text)] hover:text-[var(--text-h)]">
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                />
                Tick to test local page state
            </label>
            <p
                role="status"
                className="mt-3 inline-flex items-center gap-2 rounded-sm border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-sm tabular-nums text-[var(--text-h)]"
            >
                <span aria-hidden="true">✓</span>
                {checked ? "Test tick saved on this page only." : "This page is a placeholder — no data yet."}
            </p>
        </section>
    );
}

export default TasksItems;
