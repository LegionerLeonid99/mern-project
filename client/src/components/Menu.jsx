import { useCallback, useEffect, useRef, useState } from "react";
import kardexLogo from "../assets/kardex-logo.png";
import { resolveEffectiveTheme, usePreferences } from "../utils/preferences";
import { authHeaders, clearSession, fetchMe, getSession } from "../api/auth";
const API_BASE = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5001"
).replace(/\/$/, "");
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



const tasksItemsIcon = (

    <svg {...iconProps} aria-hidden="true">

        <path d="M9 6h11M9 12h11M9 18h11" />

        <path d="M4 6h.01M4 12h.01M4 18h.01" />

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



const preferencesIcon = (

    <svg {...iconProps} aria-hidden="true">

        <path d="M4 8h9M17 8h3" />

        <circle cx="15" cy="8" r="2" />

        <path d="M4 16h3M11 16h9" />

        <circle cx="9" cy="16" r="2" />

    </svg>

);



const logInIcon = (

    <svg {...iconProps} aria-hidden="true">

        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />

        <path d="M10 17l5-5-5-5M15 12H3" />

    </svg>

);



const logOutIcon = (

    <svg {...iconProps} aria-hidden="true">

        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />

        <path d="M16 17l5-5-5-5M21 12H9" />

    </svg>

);







// SPRINT 3 - Only workspace-wide navigation appears on the main sidebar.
const dashboardNavItems = [
    { id: "tasksitems", hash: "#tasksitems", label: "My Tasks", icon: tasksItemsIcon },
    { id: "invitations", hash: "#invitations", label: "Invitations", icon: invitationsIcon },
    { id: "activity", hash: "#activity", label: "Activity", icon: activityIcon },
    { id: "calendar", hash: "#tasksdue", label: "Calendar", icon: calendarIcon },
];



// SPRINT 3 - Project-specific navigation stays in its own sidebar.
const projectNavItems = [
    { id: "kanban", hash: "#kanban", label: "Kanban Board", icon: projectBoardIcon },
    { id: "members", hash: "#members", label: "Members", icon: membersIcon },
    { id: "calendar", hash: "#tasksdue", label: "Calendar", icon: calendarIcon },
];



const HASH_TO_ACTIVE = {

    "": "home",

    home: "home",

    projects: "projects",

    archived: "projects",

    kanban: "kanban",

    tasksitems: "tasksitems",

    tasksdone: "tasksdone",

    members: "members",

    invitations: "invitations",

    activity: "activity",

    tasksdue: "calendar",

    preferences: "preferences",

};



function getHashKey() {

    if (typeof window === "undefined") return "";

    return window.location.hash.slice(1).toLowerCase();

}



// "Rhys Meredith" -> "RM" (for the small avatar in the sidebar footer)

function getInitials(name) {

    return (name || "")

        .split(/\s+/)

        .map((part) => part[0])

        .filter(Boolean)

        .slice(0, 2)

        .join("")

        .toUpperCase();

}



function Menu() {

    const [active, setActive] = useState(() => HASH_TO_ACTIVE[getHashKey()] || "home");

    const [collapsed, setCollapsed] = useState(false);

    // SPRINT 3 - No demo projects or expandable project list.
    const [selectedProject, setSelectedProject] = useState(null);
    // SPRINT 3 - Projects.jsx can open a board while the URL remains #projects.
    // Remember that explicit project-entry event independently of the URL.
    const projectOpenedRef = useRef(false);
    const [projectTab, setProjectTab] = useState("kanban");
    const [prefs, updatePrefs] = usePreferences();

    const [session, setSession] = useState(getSession); // signed-in user, or null



    const effectiveTheme = resolveEffectiveTheme(prefs.theme);

    // SPRINT 3 - Read the same active project used by the Projects/Kanban pages.
    const syncSelectedProject = useCallback((projects) => {
        const key = getHashKey();
        // These pages always use the main sidebar.
        if (["", "home", "archived", "tasksitems", "tasksdone", "invitations", "activity", "preferences", "login"].includes(key) || (key === "projects" && !projectOpenedRef.current)) {
            setSelectedProject(null);
            return;
        }
        if (!["kanban", "members", "tasksdue"].includes(key) && !(key === "projects" && projectOpenedRef.current)) return;
        // SPRINT 3 - The main Calendar must not open the project sidebar.
        if (key === "tasksdue") {
            try {
                if (sessionStorage.getItem("kardexProjectCalendar") !== "1") {
                    setSelectedProject(null);
                    return;
                }
            } catch {
                setSelectedProject(null);
                return;
            }
        }
        let projectId = "";
        let projectName = "";
        try {
            projectId = localStorage.getItem("activeProjectId") || "";
            projectName = localStorage.getItem("activeProjectName") || "";
        } catch {
            // Storage may be disabled; leave the sidebar on its existing state.
        }
        if (!projectId) {
            setSelectedProject(null);
            return;
        }
        const project = projects.find((p) => String(p.id) === String(projectId));
        // Never invent a project if it is absent from the authenticated API result.
        setSelectedProject(project || null);
        if (project) setProjectTab(key === "members" ? "members" : key === "tasksdue" ? "calendar" : "kanban");
    }, []);

    const loadSidebarProjects = useCallback(async (signal) => {
        try {
            const response = await fetch(`${API_BASE}/api/projects`, {
                headers: authHeaders(),
                signal,
            });
            const json = await response.json();
            if (!response.ok || !json.ok || !Array.isArray(json.data)) {
                throw new Error(json.error || "Could not load projects.");
            }
            const projects = json.data.map((p) => ({
                id: p.id || p._id,
                name: p.name,
                badge: (p.name || "P").trim()[0].toUpperCase(),
            }));
            syncSelectedProject(projects);
        } catch (error) {
            if (error.name !== "AbortError") {
                // SPRINT 3 - No fake projects when the backend is unavailable.
                setSelectedProject(null);
            }
        }
    }, [syncSelectedProject]);

    useEffect(() => {
        const controller = new AbortController();
        loadSidebarProjects(controller.signal);
        return () => controller.abort();
    }, [loadSidebarProjects]);

    useEffect(() => {
        const onRefresh = () => loadSidebarProjects();
        // SPRINT 3 - A visit event means the user actually entered a project.
        // An activeprojectchange alone also fires when Projects.jsx merely
        // initializes its default selection, so that must NOT switch menus.
        const onProjectVisit = () => {
            const key = getHashKey();
            if (["projects", "kanban", "members", "tasksdue"].includes(key)) {
                projectOpenedRef.current = true;
                setProjectTab(key === "members" ? "members" : key === "tasksdue" ? "calendar" : "kanban");
            }
            loadSidebarProjects();
        };
        const onHashChange = () => {
            const key = getHashKey();
            // A genuine navigation to the project list returns to the main menu.
            if (["", "home", "projects", "archived", "tasksitems", "tasksdone", "invitations", "activity", "preferences", "login"].includes(key)) {
                projectOpenedRef.current = false;
            }
            setActive(HASH_TO_ACTIVE[key] || "home");
            loadSidebarProjects();
        };
        window.addEventListener("hashchange", onHashChange);
        window.addEventListener("projectschange", onRefresh);
        window.addEventListener("activeprojectchange", onRefresh);
        window.addEventListener("projectvisitschange", onProjectVisit);
        return () => {
            window.removeEventListener("hashchange", onHashChange);
            window.removeEventListener("projectschange", onRefresh);
            window.removeEventListener("activeprojectchange", onRefresh);
            window.removeEventListener("projectvisitschange", onProjectVisit);
        };
    }, [loadSidebarProjects]);

    // On load, check a saved token against GET /api/auth/me. This refreshes the

    // shown user and signs the browser out automatically when the token expired.

    useEffect(() => {

        if (!getSession()?.token) return undefined;

        const controller = new AbortController();

        fetchMe({ signal: controller.signal })

            .then((user) => {

                if (!user) setSession(null);

                else setSession((s) => (s ? { ...s, user } : s));

            })

            .catch(() => {}); // offline: keep the locally stored user

        return () => controller.abort();

    }, []);



    const navigateDashboard = (id, hash) => {
        projectOpenedRef.current = false;
        try { sessionStorage.removeItem("kardexProjectCalendar"); } catch { /* storage unavailable */ }

        setSelectedProject(null);

        setActive(id);

        window.location.hash = hash;

    };



    const navigateProjectItem = (item) => {
        try {
            if (item.id === "calendar") sessionStorage.setItem("kardexProjectCalendar", "1");
            else sessionStorage.removeItem("kardexProjectCalendar");
        } catch { /* storage unavailable */ }

        setProjectTab(item.id);

        window.location.assign(item.hash);

    };



    const handleBackToProjects = () => {
        projectOpenedRef.current = false;
        // SPRINT 3 - When Projects.jsx embeds its board at #projects, changing
        // to the same hash would not close that board. Reload just this route.
        if (getHashKey() === "projects") {
            window.location.reload();
            return;
        }
        try { sessionStorage.removeItem("kardexProjectCalendar"); } catch { /* storage unavailable */ }

        setSelectedProject(null);

        setActive("projects");

        window.location.hash = "#projects";

    };



    const toggleTheme = () => {

        const nextTheme = effectiveTheme === "dark" ? "light" : "dark";

        updatePrefs({ theme: nextTheme });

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

                        projectOpenedRef.current = false;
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

                                onClick={handleBackToProjects}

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

                                    onClick={() => navigateProjectItem(item)}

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

                                onClick={handleBackToProjects}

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

                                    onClick={() => navigateProjectItem(item)}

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

                            onClick={() => navigateDashboard("home", "#home")}

                            title="Home"

                            aria-label="Home"

                            aria-current={active === "home" ? "page" : undefined}

                            className={rowClass(active === "home")}

                        >

                            {homeIcon}

                        </button>

                        <button

                            type="button"

                            onClick={() => navigateDashboard("projects", "#projects")}

                            title="Projects"

                            aria-label="Projects"

                            aria-current={active === "projects" ? "page" : undefined}

                            className={rowClass(active === "projects")}

                        >

                            {projectsIcon}

                        </button>


                        {dashboardNavItems.map((item) => (

                            <button

                                key={item.id}

                                type="button"

                                onClick={() => navigateDashboard(item.id, item.hash)}

                                title={item.label}

                                aria-label={item.label}

                                aria-current={active === item.id ? "page" : undefined}

                                className={rowClass(active === item.id)}

                            >

                                {item.icon}

                            </button>

                        ))}

                    </div>

                ) : (

                    <div>

                        <button

                            type="button"

                            onClick={() => navigateDashboard("home", "#home")}

                            aria-current={active === "home" ? "page" : undefined}

                            className={rowClass(active === "home")}

                        >

                            {homeIcon}

                            Home

                        </button>
                        <button
                            type="button"
                            onClick={() => navigateDashboard("projects", "#projects")}
                            aria-current={active === "projects" ? "page" : undefined}
                            className={rowClass(active === "projects")}
                        >
                            {projectsIcon}
                            Projects
                        </button>



                        {dashboardNavItems.map((item) => (

                            <button

                                key={item.id}

                                type="button"

                                onClick={() => navigateDashboard(item.id, item.hash)}

                                aria-current={active === item.id ? "page" : undefined}

                                className={rowClass(active === item.id)}

                            >

                                {item.icon}

                                {item.label}

                            </button>

                        ))}

                    </div>

                )}

            </nav>



            <div className="mt-auto border-t border-[var(--border)] py-2">

                {session?.user ? (

                    <>

                        <div

                            className={`flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-h)] ${collapsed ? "justify-center" : ""}`}

                            title={`${session.user.name} (${session.user.email})`}

                        >

                            <span

                                aria-hidden="true"

                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[10px] font-bold text-[var(--accent)]"

                            >

                                {getInitials(session.user.name)}

                            </span>

                            {collapsed ? <span className="sr-only">{session.user.name}</span> : (

                                <span className="min-w-0 flex-1 truncate font-medium">{session.user.name}</span>

                            )}

                        </div>

                        <button

                            type="button"

                            onClick={() => {

                                clearSession();

                                setSession(null);

                                window.location.hash = "#login";

                            }}

                            title={collapsed ? "Log out" : undefined}

                            aria-label={collapsed ? "Log out" : undefined}

                            className={rowClass(false)}

                        >

                            {logOutIcon}

                            {collapsed ? <span className="sr-only">Log out</span> : "Log out"}

                        </button>

                    </>

                ) : (

                    <a

                        href="#login"

                        title={collapsed ? "Sign in" : undefined}

                        aria-label={collapsed ? "Sign in" : undefined}

                        className={rowClass(false)}

                    >

                        {logInIcon}

                        {collapsed ? <span className="sr-only">Sign in</span> : "Sign in"}

                    </a>

                )}

                <a

                    href="#preferences"

                    onClick={() => {

                        projectOpenedRef.current = false;
                        setSelectedProject(null);

                        setActive("preferences");

                    }}

                    title={collapsed ? "Preferences" : undefined}

                    aria-label={collapsed ? "Preferences" : undefined}

                    aria-current={active === "preferences" ? "page" : undefined}

                    className={rowClass(active === "preferences")}

                >

                    {preferencesIcon}

                    {collapsed ? <span className="sr-only">Preferences</span> : "Preferences"}

                </a>

                <button

                    type="button"

                    onClick={toggleTheme}

                    title={collapsed ? (effectiveTheme === "dark" ? "Light theme" : "Dark theme") : undefined}

                    aria-label={collapsed ? (effectiveTheme === "dark" ? "Light theme" : "Dark theme") : undefined}

                    className={rowClass(false)}

                >

                    {effectiveTheme === "dark" ? (

                        <svg {...iconProps} aria-hidden="true">

                            <circle cx="12" cy="12" r="4" />

                            <path d="M12 2v2M12 20v2m-7.07-15.07 1.41 1.41m11.32 11.32 1.41-1.41M2 12h2m16 0h2m-15.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41" />

                        </svg>

                    ) : (

                        <svg {...iconProps} aria-hidden="true">

                            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />

                        </svg>

                    )}

                    {collapsed ? (

                        <span className="sr-only">{effectiveTheme === "dark" ? "Light theme" : "Dark theme"}</span>

                    ) : effectiveTheme === "dark" ? (

                        "Light theme"

                    ) : (

                        "Dark theme"

                    )}

                </button>

            </div>

        </aside>

    );

}



export default Menu;