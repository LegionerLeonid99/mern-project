import { useEffect, useRef, useState } from "react";

// Context header for the content column (right of the sidebar).
// Not a primary navigation bar: primary navigation lives in Menu.jsx. This bar
// shows where the user is, what the page is for, a workspace search box (⌘K / Ctrl+K),
// and today's date (task scheduling context).

const pageMeta = {
    home: { crumb: "Home", blurb: "Workspace overview." },
    login: { crumb: "Login", blurb: "Sign in to CM6311 — Group 10." },
    projects: { crumb: "Projects", blurb: "All projects in this workspace." },
    tasksitems: { crumb: "Tasks Items", blurb: "Tasks currently on the board." },
    tasksdone: { crumb: "Tasks Done", blurb: "Completed task history." },
    tasksdue: { crumb: "Tasks Due", blurb: "Scheduled task dates." },
    invitations: { crumb: "Invitations", blurb: "Projects that have invited you to collaborate." },
    activity: { crumb: "Activity", blurb: "Everything that's happened across your projects." },
};

const searchableItems = [
    { id: "home", label: "Home", href: "#home", category: "Page", blurb: "Workspace overview" },
    { id: "projects", label: "Projects", href: "#projects", category: "Page", blurb: "All projects in this workspace" },
    { id: "project-a", label: "Project A", href: "#projects", category: "Project", blurb: "Kanban board & tasks for Project A" },
    { id: "project-b", label: "Project B", href: "#projects", category: "Project", blurb: "Kanban board & tasks for Project B" },
    { id: "tasksitems", label: "Tasks Items", href: "#tasksitems", category: "Board", blurb: "Tasks currently on the board" },
    { id: "tasksdone", label: "Tasks Done", href: "#tasksdone", category: "Board", blurb: "Completed task history" },
    { id: "tasksdue", label: "Tasks Due", href: "#tasksdue", category: "Calendar", blurb: "Scheduled task dates" },
    { id: "invitations", label: "Invitations", href: "#invitations", category: "Page", blurb: "Projects that have invited you to collaborate" },
    { id: "activity", label: "Activity", href: "#activity", category: "Page", blurb: "Everything that's happened across your projects" },
];

const pad2 = (n) => String(n).padStart(2, "0");

const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/i.test(
        navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ""
    );
const shortcutLabel = isMac ? "⌘K" : "Ctrl+K";
const shortcutAria = isMac ? "Meta+K" : "Control+K";

function Header({ page }) {
    const meta = pageMeta[page] || pageMeta.home;
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const inputRef = useRef(null);
    const searchWrapRef = useRef(null);

    useEffect(() => {
        const onKeyDown = (e) => {
            const hasModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
            if (hasModifier && !e.altKey && e.key.toLowerCase() === "k") {
                e.preventDefault();
                inputRef.current?.focus();
                setOpen(true);
            } else if (e.key === "Escape") {
                setOpen(false);
            }
        };

        const onMouseDown = (e) => {
            if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
                setOpen(false);
            }
        };

        window.addEventListener("keydown", onKeyDown);
        document.addEventListener("mousedown", onMouseDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("mousedown", onMouseDown);
        };
    }, []);

    const trimmedQuery = query.trim();
    const normalizedQuery = trimmedQuery.toLowerCase();
    const matches = normalizedQuery
        ? searchableItems.filter(
              (item) =>
                  item.label.toLowerCase().includes(normalizedQuery) ||
                  item.category.toLowerCase().includes(normalizedQuery) ||
                  item.blurb.toLowerCase().includes(normalizedQuery)
          )
        : [];

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        if (matches.length > 0) {
            window.location.hash = matches[0].href;
            setOpen(false);
        }
    };

    const now = new Date();
    const isoDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const dateLabel = now.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return (
        <header className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--border)] bg-[var(--bg)] px-6 py-2.5 md:px-8">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-left">
                <nav aria-label="Breadcrumb">
                    <span aria-current="page" className="truncate text-sm font-semibold text-[var(--text-h)]">
                        {meta.crumb}
                    </span>
                </nav>
                <span aria-hidden="true" className="hidden h-4 w-px bg-[var(--border)] sm:block" />
                <p className="hidden text-[13px] text-[var(--text)] sm:block">{meta.blurb}</p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
                <div ref={searchWrapRef} className="relative">
                    <form role="search" aria-label="Workspace search" onSubmit={handleSearchSubmit} className="relative">
                        <label htmlFor="header-search-input" className="sr-only">
                            Search tasks, projects, and pages
                        </label>
                        <svg
                            width={16}
                            height={16}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.7}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--text)]"
                        >
                            <circle cx="11" cy="11" r="7" />
                            <path d="m20 20-3.5-3.5" />
                        </svg>
                        <input
                            id="header-search-input"
                            ref={inputRef}
                            type="search"
                            aria-keyshortcuts={shortcutAria}
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setOpen(true);
                            }}
                            onFocus={() => setOpen(true)}
                            placeholder="Search tasks, projects…"
                            className="min-h-9 w-48 rounded-sm border border-[var(--border-strong)] bg-[var(--code-bg)] pr-14 pl-8 text-[13px] text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:bg-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] [&::-webkit-search-cancel-button]:hidden sm:w-64 md:w-72"
                        />
                        {query ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setQuery("");
                                    setOpen(false);
                                    inputRef.current?.focus();
                                }}
                                aria-label="Clear search"
                                className="absolute top-1/2 right-1 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <svg
                                    width={14}
                                    height={14}
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                >
                                    <path d="M18 6 6 18M6 6l12 12" />
                                </svg>
                            </button>
                        ) : (
                            <kbd
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-sm border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--text)]"
                            >
                                {shortcutLabel}
                            </kbd>
                        )}
                    </form>

                    {open && trimmedQuery.length > 0 && (
                        <div
                            role="region"
                            aria-label="Search results"
                            className="absolute top-full right-0 left-0 z-20 mt-1.5 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--code-bg)] shadow-[var(--shadow)]"
                        >
                            {matches.length > 0 ? (
                                <ul className="m-0 list-none p-0">
                                    {matches.map((item) => (
                                        <li key={item.id} className="border-b border-[var(--border)] last:border-b-0">
                                            <a
                                                href={item.href}
                                                onClick={() => setOpen(false)}
                                                className="flex min-h-10 items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                            >
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-[13px] font-medium text-[var(--text-h)]">
                                                        {item.label}
                                                    </span>
                                                    <span className="block truncate text-[11px] text-[var(--text)]">
                                                        {item.blurb}
                                                    </span>
                                                </span>
                                                <span className="shrink-0 rounded-sm border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text)]">
                                                    {item.category}
                                                </span>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p role="status" className="px-3 py-2.5 text-left text-xs text-[var(--text)]">
                                    No results for “{trimmedQuery}”.
                                </p>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex shrink-0 items-baseline gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text)]">Today</span>
                    <time dateTime={isoDate} className="text-[13px] font-[450] tabular-nums text-[var(--text-h)]">
                        {dateLabel}
                    </time>
                </div>
            </div>
        </header>
    );
}

export default Header;