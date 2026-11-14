// Context header for the content column (right of the sidebar).
// Not a navigation bar: navigation lives only in Menu.jsx. This bar shows the
// three facts the sidebar does not carry: where the user is, what the page is
// for, and today's date (task scheduling context).

const pageMeta = {
    home: { crumb: "Home", blurb: "Workspace overview." },
    login: { crumb: "Login", blurb: "Sign in to CM6311 — Group 10." },
    projects: { crumb: "Projects", blurb: "All projects in this workspace." },
    tasksitems: { crumb: "Tasks Items", blurb: "Tasks currently on the board." },
    tasksdone: { crumb: "Tasks Done", blurb: "Completed task history." },
    tasksdue: { crumb: "Tasks Due", blurb: "Scheduled task dates." },
};

const pad2 = (n) => String(n).padStart(2, "0");

function Header({ page }) {
    const meta = pageMeta[page] || pageMeta.home;

    const now = new Date();
    const isoDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const dateLabel = now.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return (
        <header className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--border)] bg-[var(--bg)] px-6 py-2.5 md:px-8">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-left">
                <nav aria-label="Breadcrumb">
                    <span aria-current="page" className="truncate text-sm font-semibold text-[var(--text-h)]">
                        {meta.crumb}
                    </span>
                </nav>
                <span aria-hidden="true" className="hidden h-4 w-px bg-[var(--border)] sm:block" />
                <p className="hidden text-[13px] text-[var(--text)] sm:block">{meta.blurb}</p>
            </div>

            <div className="flex shrink-0 items-baseline gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text)]">Today</span>
                <time dateTime={isoDate} className="text-[13px] font-[450] tabular-nums text-[var(--text-h)]">
                    {dateLabel}
                </time>
            </div>
        </header>
    );
}

export default Header;
