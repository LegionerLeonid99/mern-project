import { useEffect, useState } from "react";
import kardexLogo from "../assets/kardex-logo.png";

// Line icons, 16px, stroke inherits currentColor (Toolfolio.com sidebar style)
const iconProps = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
};

const homeIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V21h14V9.5" />
        <path d="M9 21v-6h6v6" />
    </svg>
);

const projectsIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
);

const projectBoardIcon = (
    <svg {...iconProps} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M8 7v7M12 7v4M16 7v9" />
    </svg>
);

const calendarIcon = (
    <svg {...iconProps} aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
);

const invitationsIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
);

const activityIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
);

const membersIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
);

const projectsList = [
    { id: "project-a", name: "Project A", badge: "A" },
    { id: "project-b", name: "Project B", badge: "B" },
];

const projectNavItems = [
    { id: "home", label: "Home", icon: homeIcon },
    { id: "members", label: "Members", icon: membersIcon },
    { id: "calendar", label: "Calendar", icon: calendarIcon },
];

function getInitialTheme() {
    try {
        const saved = localStorage.getItem("theme");
        if (saved === "light" || saved === "dark") return saved;
    } catch {
        // ignore storage errors
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function Menu() {
    const dashboardTabs = ["home", "projects", "invitations", "activity"];
    const initialTab = () => {
        const key = window.location.hash.slice(1).toLowerCase();
        return dashboardTabs.includes(key) ? key : "home";
    };
    const [active, setActive] = useState(initialTab);
    const [collapsed, setCollapsed] = useState(false);
    const [projectsOpen, setProjectsOpen] = useState(true);
    const [selectedProject, setSelectedProject] = useState(null);
    const [projectTab, setProjectTab] = useState("home");
    const [theme, setTheme] = useState(getInitialTheme);

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem("theme", theme);
        } catch {
            // ignore storage errors
        }
    }, [theme]);

    useEffect(() => {
        const onHashChange = () => {
            const key = window.location.hash.slice(1).toLowerCase();
            if (dashboardTabs.includes(key)) {
                setSelectedProject(null);
                setActive(key);
            } else if (key === "") {
                setActive("home");
            }
        };
        window.addEventListener("hashchange", onHashChange);
        return () => window.removeEventListener("hashchange", onHashChange);
        // dashboardTabs is a fixed array redeclared each render, not state —
        // safe to leave out of the dependency list.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const navigateDashboard = (id) => {
        setSelectedProject(null);
        setActive(id);
        if (dashboardTabs.includes(id)) {
            window.location.hash = `#${id}`;
        }
    };

    const selectProject = (project) => {
        setSelectedProject(project);
        setProjectTab("home");
    };

    const rowClass = (isActive) =>
        `flex min-h-9 w-full items-center text-sm font-[450] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
            collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2"
        } ${
            isActive
                ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                : "text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)]"
        }`;

    return (
        <aside
            aria-label="Sidebar"
            className={`sticky top-0 flex max-h-svh shrink-0 flex-col items-stretch border-r border-[var(--border)] bg-[var(--code-bg)] text-left transition-[width] duration-200 ${
                collapsed ? "w-14" : "w-64"
            }`}
        >
            <div className={collapsed ? "flex flex-col items-center gap-1 px-2 pt-3 pb-3" : "flex items-center justify-between gap-2 px-3 pt-3 pb-3"}>
                <a
                    href="#home"
                    onClick={() => {
                        setSelectedProject(null);
                        setActive("home");
                    }}
                    aria-label={collapsed ? "KARDEX Home" : undefined}
                    title={collapsed ? "KARDEX" : undefined}
                    className={`flex h-10 items-center gap-2 rounded px-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        collapsed ? "w-full justify-center" : "min-w-0 flex-1"
                    }`}
                >
                    <img src={kardexLogo} alt="" className="h-6 w-6 shrink-0 rounded-sm" />
                    {!collapsed && (
                        <span className="truncate text-sm font-semibold tracking-wide text-[var(--text-h)]">KARDEX</span>
                    )}
                </a>
                <button
                    type="button"
                    onClick={() => setCollapsed((c) => !c)}
                    aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    aria-expanded={!collapsed}
                    title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    className={`flex h-9 shrink-0 items-center justify-center rounded text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                        collapsed ? "w-full" : "w-9"
                    }`}
                >
                    {collapsed ? (
                        <svg {...iconProps} aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18M12 9l3 3-3 3" />
                        </svg>
                    ) : (
                        <svg {...iconProps} aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18M14 9l-3 3 3 3" />
                        </svg>
                    )}
                </button>
            </div>

            <div className="border-t border-[var(--border)]" />

            <nav
                aria-label={selectedProject ? `${selectedProject.name} navigation` : "Primary"}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2"
            >
                {selectedProject ? (
                    collapsed ? (
                        <div>
                            <button
                                type="button"
                                onClick={() => setSelectedProject(null)}
                                title="All Projects"
                                aria-label="Back to All Projects"
                                className={rowClass(false)}
                            >
                                <svg {...iconProps} aria-hidden="true">
                                    <path d="m15 18-6-6 6-6" />
                                </svg>
                            </button>
                            <div
                                title={selectedProject.name}
                                className="mx-auto my-1.5 flex h-7 w-7 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--social-bg)] text-xs font-semibold text-[var(--text-h)]"
                            >
                                {selectedProject.badge}
                            </div>
                            <div className="my-1 border-t border-[var(--border)]" />
                            {projectNavItems.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setProjectTab(item.id)}
                                    title={item.label}
                                    aria-label={item.label}
                                    aria-current={projectTab === item.id ? "page" : undefined}
                                    className={rowClass(projectTab === item.id)}
                                >
                                    {item.icon}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div>
                            <button
                                type="button"
                                onClick={() => setSelectedProject(null)}
                                className="flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <svg {...iconProps} aria-hidden="true">
                                    <path d="m15 18-6-6 6-6" />
                                </svg>
                                All Projects
                            </button>
                            <div className="mt-1 mb-1.5 flex items-center gap-2.5 border-b border-[var(--border)] px-3 py-2">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--social-bg)] text-xs font-semibold text-[var(--text-h)]">
                                    {selectedProject.badge}
                                </span>
                                <span className="truncate text-sm font-semibold text-[var(--text-h)]">
                                    {selectedProject.name}
                                </span>
                            </div>
                            {projectNavItems.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setProjectTab(item.id)}
                                    aria-current={projectTab === item.id ? "page" : undefined}
                                    className={rowClass(projectTab === item.id)}
                                >
                                    {item.icon}
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    )
                ) : collapsed ? (
                    <div>
                        <button
                            type="button"
                            onClick={() => navigateDashboard("home")}
                            title="Home"
                            aria-label="Home"
                            aria-current={active === "home" ? "page" : undefined}
                            className={rowClass(active === "home")}
                        >
                            {homeIcon}
                        </button>
                        <button
                            type="button"
                            onClick={() => navigateDashboard("projects")}
                            title="Projects"
                            aria-label="Projects"
                            aria-current={active === "projects" ? "page" : undefined}
                            className={rowClass(active === "projects")}
                        >
                            {projectsIcon}
                        </button>
                        <div className="my-1 border-t border-[var(--border)]" />
                        {projectsList.map((project) => (
                            <button
                                key={project.id}
                                type="button"
                                onClick={() => selectProject(project)}
                                title={project.name}
                                aria-label={project.name}
                                className={rowClass(false)}
                            >
                                <span className="flex h-5 w-5 items-center justify-center rounded-sm border border-[var(--border)] text-[11px] font-semibold">
                                    {project.badge}
                                </span>
                            </button>
                        ))}
                        <div className="my-1 border-t border-[var(--border)]" />
                        <button
                            type="button"
                            onClick={() => navigateDashboard("invitations")}
                            title="Invitations"
                            aria-label="Invitations"
                            aria-current={active === "invitations" ? "page" : undefined}
                            className={rowClass(active === "invitations")}
                        >
                            {invitationsIcon}
                        </button>
                        <button
                            type="button"
                            onClick={() => navigateDashboard("activity")}
                            title="Activity"
                            aria-label="Activity"
                            aria-current={active === "activity" ? "page" : undefined}
                            className={rowClass(active === "activity")}
                        >
                            {activityIcon}
                        </button>
                        <div className="my-1 border-t border-[var(--border)]" />
                        <button
                            type="button"
                            onClick={() => navigateDashboard("calendar")}
                            title="Calendar"
                            aria-label="Calendar"
                            aria-current={active === "calendar" ? "page" : undefined}
                            className={rowClass(active === "calendar")}
                        >
                            {calendarIcon}
                        </button>
                    </div>
                ) : (
                    <div>
                        <button
                            type="button"
                            onClick={() => navigateDashboard("home")}
                            aria-current={active === "home" ? "page" : undefined}
                            className={rowClass(active === "home")}
                        >
                            {homeIcon}
                            Home
                        </button>

                        <div>
                            <div
                                className={`flex items-center transition-colors ${
                                    active === "projects"
                                        ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                                        : "text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)]"
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={() => navigateDashboard("projects")}
                                    aria-current={active === "projects" ? "page" : undefined}
                                    className="flex min-h-9 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-sm font-[450] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    {projectsIcon}
                                    <span className="truncate">Projects</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setProjectsOpen((o) => !o)}
                                    aria-expanded={projectsOpen}
                                    aria-label={projectsOpen ? "Collapse projects" : "Expand projects"}
                                    className="flex h-9 w-9 shrink-0 items-center justify-center text-current focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    <svg
                                        {...iconProps}
                                        aria-hidden="true"
                                        className={`transition-transform ${projectsOpen ? "rotate-90" : ""}`}
                                    >
                                        <path d="m9 6 6 6-6 6" />
                                    </svg>
                                </button>
                            </div>

                            {projectsOpen && (
                                <div className="py-0.5">
                                    {projectsList.map((project) => (
                                        <button
                                            key={project.id}
                                            type="button"
                                            onClick={() => selectProject(project)}
                                            className="flex min-h-9 w-full items-center gap-2.5 py-2 pr-3 pl-9 text-left text-sm font-[450] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                        >
                                            {projectBoardIcon}
                                            <span className="truncate">{project.name}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={() => navigateDashboard("invitations")}
                            aria-current={active === "invitations" ? "page" : undefined}
                            className={rowClass(active === "invitations")}
                        >
                            {invitationsIcon}
                            Invitations
                        </button>

                        <button
                            type="button"
                            onClick={() => navigateDashboard("activity")}
                            aria-current={active === "activity" ? "page" : undefined}
                            className={rowClass(active === "activity")}
                        >
                            {activityIcon}
                            Activity
                        </button>

                        <button
                            type="button"
                            onClick={() => navigateDashboard("calendar")}
                            aria-current={active === "calendar" ? "page" : undefined}
                            className={rowClass(active === "calendar")}
                        >
                            {calendarIcon}
                            Calendar
                        </button>
                    </div>
                )}
            </nav>

            <div className="mt-auto border-t border-[var(--border)] py-2">
                <button
                    type="button"
                    onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                    title={collapsed ? (theme === "dark" ? "Light theme" : "Dark theme") : undefined}
                    aria-label={collapsed ? (theme === "dark" ? "Light theme" : "Dark theme") : undefined}
                    className={rowClass(false)}
                >
                    {theme === "dark" ? (
                        <svg {...iconProps} aria-hidden="true">
                            <circle cx="12" cy="12" r="4" />
                            <path d="M12 2v2M12 20v2m-7.07-15.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-15.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41" />
                        </svg>
                    ) : (
                        <svg {...iconProps} aria-hidden="true">
                            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                        </svg>
                    )}
                    {collapsed ? (
                        <span className="sr-only">{theme === "dark" ? "Light theme" : "Dark theme"}</span>
                    ) : theme === "dark" ? (
                        "Light theme"
                    ) : (
                        "Dark theme"
                    )}
                </button>
                <a
                    href="#login"
                    title={collapsed ? "Log out" : undefined}
                    aria-label={collapsed ? "Log out" : undefined}
                    className={rowClass(false)}
                >
                    <svg {...iconProps} aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
                    {collapsed ? <span className="sr-only">Log out</span> : "Log out"}
                </a>
            </div>
        </aside>
    );
}

export default Menu;