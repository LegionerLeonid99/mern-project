import { useCallback, useEffect, useRef, useState } from "react";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { DESKTOP_BREAKPOINT_QUERY } from "../utils/platform";
import { SIDEBAR_TOGGLE_EVENT } from "../utils/shortcuts";
import { isDarkLikeTheme, resolveEffectiveTheme, usePreferences, useUserProfile } from "../utils/preferences";
import { API_BASE, authHeaders, fetchMe, getSession, logout } from "../api/auth";
import { api as projectsApi } from "../api/projects";
import CreateProjectDialog from "./CreateProjectDialog";
import LogoutConfirmDialog from "./LogoutConfirmDialog";
import { initialsFor } from "../utils/assignees";
import VerifiedBadge from "./ui/VerifiedBadge";
import {
    MAX_SIDEBAR_PROJECTS,
    getProjectVisitMap,
    recordProjectVisit,
    sortAndLimitRecentProjects,
} from "../utils/recentProjects";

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

const promptsIcon = (
    <svg {...iconProps} aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 9h8M8 13h5" />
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

// Lucide-style "archive" box icon for the Archived projects nav item.
const archivedIcon = (
    <svg {...iconProps} aria-hidden="true">
        <rect width="20" height="5" x="2" y="3" rx="1" />
        <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
        <path d="M10 12h4" />
    </svg>
);
const dashboardNavItems = [
    { id: "tasksitems", hash: "#tasksitems", label: "Tasks", icon: tasksItemsIcon },
    { id: "allprompts", hash: "#allprompts", label: "Prompt Library", icon: promptsIcon },
    { id: "invitations", hash: "#invitations", label: "Invitations", icon: invitationsIcon },
    { id: "activity", hash: "#activity", label: "Activity", icon: activityIcon },
    { id: "calendar", hash: "#personalcalendar", label: "Calendar", icon: calendarIcon },
    // Workspace-level: archived projects live outside any selected project.
    { id: "archived", hash: "#archived", label: "Archived Projects", icon: archivedIcon },
];

const projectNavItems = [
    { id: "home", hash: "#kanban", label: "Board", icon: homeIcon },
    { id: "tasksitems", hash: "#tasksitems", label: "Tasks", icon: tasksItemsIcon },
    { id: "members", hash: "#members", label: "Members", icon: membersIcon },
    // Scoped to the currently open project (navigateProjectItem below appends
    // ?projectId=<id> so Activity.jsx's existing "Project" filter pre-selects
    // this project rather than showing every project the user belongs to).
    { id: "activity", hash: "#activity", label: "Activity", icon: activityIcon },
    // Per-project calendar page: the Kanban route's Calendar tab (KanbanPage
    // readView() honours ?view= on #kanban), not the workspace-wide Tasks Due list.
    { id: "calendar", hash: "#kanban?view=calendar", label: "Calendar", icon: calendarIcon },
    // Per-project Prompt Library (#prompts) and Task Archive (#taskarchive),
    // scoped to the currently open project (activeProjectId).
    { id: "prompts", hash: "#prompts", label: "Prompt Library", icon: promptsIcon },
    { id: "taskarchive", hash: "#taskarchive", label: "Archived Tasks", icon: archivedIcon },
];

const HASH_TO_ACTIVE = {
    "": "home",
    home: "home",
    setup: "home",
    projects: "projects",
    archived: "archived",
    prompts: "projects",
    taskarchive: "projects",
    allprompts: "allprompts",
    kanban: "kanban",
    tasksitems: "tasksitems",
    members: "members",
    invitations: "invitations",
    activity: "activity",
    // #tasksdue is the Tasks page filtered to due/overdue — it highlights
    // "Tasks" (tasksitems), not Calendar, which is a different page entirely.
    tasksdue: "tasksitems",
    personalcalendar: "calendar",
    preferences: "preferences",
};

function getHashKey() {
    if (typeof window === "undefined") return "";
    // Strip ?key=value params (e.g. #kanban?view=calendar) so route matching still works.
    return window.location.hash.slice(1).split("?")[0].toLowerCase();
}

// Kanban view tab carried in the hash query (#kanban?view=calendar), or null.
function getHashView() {
    if (typeof window === "undefined") return null;
    const [, query] = window.location.hash.slice(1).split("?");
    return new URLSearchParams(query || "").get("view");
}

function resolveProjectTab(key, view = getHashView()) {
    if (key === "tasksitems") return "tasksitems";
    if (key === "members") return "members";
    if (key === "activity") return "activity";
    if (key === "prompts") return "prompts";
    if (key === "taskarchive") return "taskarchive";
    if (key === "kanban" && view === "calendar") return "calendar";
    return "home";
}

function Menu() {
    // Sidebar highlight/tab state derived from the URL, incl. the Kanban view
    // param (#kanban?view=calendar → "Calendar" entry/tab instead of the project "Board" entry).
    const [active, setActive] = useState(() => {
        const key = getHashKey();
        if (key === "kanban" && getHashView() === "calendar") return "calendar";
        return HASH_TO_ACTIVE[key] || "home";
    });
    const [projectsOpen, setProjectsOpen] = useState(true);
    const [showCreateProject, setShowCreateProject] = useState(false);
    const [allProjects, setAllProjects] = useState([]);
    const allProjectsRef = useRef([]);
    const projectsAbortRef = useRef(null);
    const [apiConnected, setApiConnected] = useState(false);
    const [visitMap, setVisitMap] = useState(getProjectVisitMap);
    const [selectedProject, setSelectedProject] = useState(null);
    const projectOpenedRef = useRef(false);
    const selectedProjectIdRef = useRef("");
    const [projectTab, setProjectTab] = useState(() => resolveProjectTab(getHashKey()));
    const [prefs, updatePrefs] = usePreferences();
    const [profile] = useUserProfile();

    console.log(prefs);
    console.log(updatePrefs);
    const collapsed = Boolean(prefs.sidebarCollapsed);
    const [animateWidth, setAnimateWidth] = useState(false);
    const widthAnimTimerRef = useRef(null);
    const [session, setSession] = useState(getSession);
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

    useEffect(() => {
        return () => {
            if (widthAnimTimerRef.current) {
                window.clearTimeout(widthAnimTimerRef.current);
            }
        };
    }, []);

    const toggleCollapsed = useCallback(() => {
        if (widthAnimTimerRef.current) window.clearTimeout(widthAnimTimerRef.current);
        setAnimateWidth(true);
        updatePrefs({ sidebarCollapsed: !collapsed });
        widthAnimTimerRef.current = window.setTimeout(() => {
            setAnimateWidth(false);
            widthAnimTimerRef.current = null;
        }, 240);
    }, [collapsed, updatePrefs]);

    useEffect(() => {
        const onSidebarToggle = () => {
            if (!window.matchMedia(DESKTOP_BREAKPOINT_QUERY).matches) return;
            toggleCollapsed();
        };
        window.addEventListener(SIDEBAR_TOGGLE_EVENT, onSidebarToggle);
        return () => window.removeEventListener(SIDEBAR_TOGGLE_EVENT, onSidebarToggle);
    }, [toggleCollapsed]);

    const effectiveTheme = resolveEffectiveTheme(prefs.theme);

    const projectsList = sortAndLimitRecentProjects(allProjects, MAX_SIDEBAR_PROJECTS, visitMap);

    const syncSelectedProject = useCallback((projects) => {
        const key = getHashKey();
        if (
            [
                "",
                "home",
                "setup",
                "archived",
                "allprompts",
                "tasksdue",
                "invitations",
                "personalcalendar",
                "preferences",
                "login",
            ].includes(key) ||
            // activity is shared between the dashboard's workspace-wide nav
            // item and the per-project sidebar's own Activity tab (same
            // #activity route, just with a project pre-selected via
            // ?projectId= — see navigateProjectItem) — same "is a project
            // already open" check tasksitems uses, rather than always
            // clearing the selection the way it did before projects had
            // their own Activity entry.
            ((key === "projects" || key === "tasksitems" || key === "activity") && !projectOpenedRef.current)
        ) {
            selectedProjectIdRef.current = "";
            setSelectedProject(null);
            return;
        }
        if (
            !["kanban", "members", "prompts", "taskarchive", "tasksitems", "activity"].includes(key) &&
            !(key === "projects" && projectOpenedRef.current)
        ) {
            return;
        }
        let projectId = "";
        try {
            projectId = localStorage.getItem("activeProjectId") || selectedProjectIdRef.current || "";
        } catch {
            // Storage may be disabled; fall back to in-memory selection.
            projectId = selectedProjectIdRef.current || "";
        }
        if (!projectId) {
            selectedProjectIdRef.current = "";
            setSelectedProject(null);
            return;
        }
        const project = projects.find((p) => String(p.id) === String(projectId));
        selectedProjectIdRef.current = project ? String(project.id) : "";
        setSelectedProject(project || null);
        if (project) {
            setProjectTab(resolveProjectTab(key));
        }
    }, []);

    const loadSidebarProjects = useCallback(
        async (signal) => {
            if (!getSession()?.token) {
                setApiConnected(false);
                allProjectsRef.current = [];
                setAllProjects([]);
                setSelectedProject(null);
                return;
            }
            const activeController = signal ? null : new AbortController();
            if (activeController) {
                projectsAbortRef.current?.abort();
                projectsAbortRef.current = activeController;
            }
            const effectiveSignal = signal || activeController.signal;
            try {
                const response = await fetch(`${API_BASE}/api/projects`, {
                    headers: authHeaders(),
                    signal: effectiveSignal,
                });
                const json = await response.json();
                if (!response.ok || !json.ok || !Array.isArray(json.data)) {
                    throw new Error(json.error || "Could not load projects.");
                }
                setApiConnected(true);
                const projects = json.data.map((p) => ({
                    id: p.id || p._id,
                    name: p.name,
                    badge: ((p.name || "").trim()[0] || "P").toUpperCase(),
                    lastVisitedAt: p.lastVisitedAt,
                    createdAt: p.createdAt,
                }));
                allProjectsRef.current = projects;
                setAllProjects(projects);
                syncSelectedProject(projects);
            } catch (error) {
                if (error.name !== "AbortError") {
                    setApiConnected(false);
                    allProjectsRef.current = [];
                    setAllProjects([]);
                    setSelectedProject(null);
                }
            }
        },
        [syncSelectedProject],
    );

    useEffect(() => {
        const controller = new AbortController();
        queueMicrotask(() => {
            if (!controller.signal.aborted) loadSidebarProjects(controller.signal);
        });
        return () => {
            controller.abort();
            projectsAbortRef.current?.abort();
        };
    }, [loadSidebarProjects]);

    useEffect(() => {
        const onRefresh = () => loadSidebarProjects();
        const onProjectVisit = () => {
            setVisitMap(getProjectVisitMap());
            const key = getHashKey();
            if (["projects", "kanban", "members", "prompts", "taskarchive", "tasksitems", "activity"].includes(key)) {
                projectOpenedRef.current = true;
                setProjectTab(resolveProjectTab(key));
            }
            syncSelectedProject(allProjectsRef.current);
        };
        const onHashChange = () => {
            const key = getHashKey();
            if (
                [
                    "",
                    "home",
                    "setup",
                    "projects",
                    "archived",
                    "allprompts",
                    "tasksdue",
                    "invitations",
                    "personalcalendar",
                    "preferences",
                    "login",
                ].includes(key)
            ) {
                // activity is deliberately left out here: navigateDashboard
                // already clears the selection itself before changing the
                // hash for the dashboard's own Activity nav item, and
                // syncSelectedProject (below) applies the same "only clear
                // if no project is already open" rule tasksitems uses for
                // the project sidebar's Activity tab.
                projectOpenedRef.current = false;
                selectedProjectIdRef.current = "";
                setSelectedProject(null);
            }
            if (key === "kanban") {
                const onCalendar = getHashView() === "calendar";
                setActive(onCalendar ? "calendar" : "kanban");
                setProjectTab(onCalendar ? "calendar" : "home");
            } else {
                const mapped = HASH_TO_ACTIVE[key];
                if (mapped) {
                    setActive(mapped);
                }
                if (["members", "prompts", "taskarchive", "tasksitems", "activity"].includes(key)) {
                    setProjectTab(resolveProjectTab(key));
                }
            }
            syncSelectedProject(allProjectsRef.current);
        };
        window.addEventListener("hashchange", onHashChange);
        window.addEventListener("projectschange", onRefresh);
        window.addEventListener("sessionchange", onRefresh);
        window.addEventListener("activeprojectchange", onRefresh);
        window.addEventListener("projectvisitschange", onProjectVisit);
        return () => {
            window.removeEventListener("hashchange", onHashChange);
            window.removeEventListener("projectschange", onRefresh);
            window.removeEventListener("sessionchange", onRefresh);
            window.removeEventListener("activeprojectchange", onRefresh);
            window.removeEventListener("projectvisitschange", onProjectVisit);
        };
    }, [loadSidebarProjects, syncSelectedProject]);

    useEffect(() => {
        const syncSession = () => setSession(getSession());
        const onStorage = (event) => {
            if (!event.key || event.key === "g10.session") {
                syncSession();
            }
        };
        window.addEventListener("sessionchange", syncSession);
        window.addEventListener("storage", onStorage);

        let controller;
        if (getSession()?.token) {
            controller = new AbortController();
            fetchMe({ signal: controller.signal })
                .then((user) => {
                    if (!user) setSession(null);
                    else setSession(getSession());
                })
                .catch(() => { });
        }
        return () => {
            controller?.abort();
            window.removeEventListener("sessionchange", syncSession);
            window.removeEventListener("storage", onStorage);
        };
    }, []);

    const handleCreateProject = async (fields) => {
        await projectsApi("", { method: "POST", body: JSON.stringify(fields) });
        setShowCreateProject(false);
        window.dispatchEvent(new Event("projectschange"));
    };

    const navigateDashboard = (id, hash) => {
        projectOpenedRef.current = false;
        selectedProjectIdRef.current = "";
        setSelectedProject(null);
        setActive(id);
        window.location.hash = hash;
    };

    // Switches the sidebar to project mode and opens the project's Kanban board.
    const selectProject = (project) => {
        projectOpenedRef.current = true;
        selectedProjectIdRef.current = String(project.id);
        try {
            localStorage.setItem("activeProjectId", String(project.id));
            localStorage.setItem("activeProjectName", project.name);
        } catch {
            /* storage unavailable */
        }
        recordProjectVisit(project.id, project.name);
        setSelectedProject(project);
        setProjectTab("home");
        setActive("home");
        window.location.assign("#kanban");
    };

    const navigateProjectItem = (item) => {
        setProjectTab(item.id);
        if (selectedProject) {
            try {
                localStorage.setItem("activeProjectId", String(selectedProject.id));
                localStorage.setItem("activeProjectName", selectedProject.name);
            } catch {
                /* storage unavailable */
            }
            if (item.id === "calendar") {
                recordProjectVisit(selectedProject.id, selectedProject.name);
            } else {
                window.dispatchEvent(new Event("activeprojectchange"));
            }
        }
        const targetHash =
            item.id === "tasksitems"
                ? selectedProject?.name
                    ? `#tasksitems?mine=1&project=${encodeURIComponent(selectedProject.name)}`
                    : "#tasksitems?mine=1"
                : item.id === "activity"
                    ? selectedProject?.id
                        ? `#activity?projectId=${encodeURIComponent(selectedProject.id)}`
                        : "#activity"
                    : item.hash;
        window.location.assign(targetHash);
    };

    const handleBackToProjects = () => {
        projectOpenedRef.current = false;
        selectedProjectIdRef.current = "";
        setSelectedProject(null);
        setActive("projects");
        if (getHashKey() !== "projects") {
            window.location.hash = "#projects";
        }
    };

    const toggleTheme = () => {
        const nextTheme = isDarkLikeTheme(effectiveTheme) ? "light" : "dark";
        updatePrefs({ theme: nextTheme });
    };

    // --- Mobile slide-over drawer (below the lg breakpoint) ---------------
    // Below 1024px the sidebar is hidden and opens as a modal drawer instead
    // of the persistent rail. Header.jsx owns the hamburger trigger; the two
    // components stay decoupled via custom window events.
    const [isWide, setIsWide] = useState(() => window.matchMedia(DESKTOP_BREAKPOINT_QUERY).matches);
    const [mobileOpen, setMobileOpen] = useState(false);
    const drawerRef = useRef(null);
    const drawerCloseRef = useRef(null);
    const drawerMode = !isWide;
    // The icon rail only exists on desktop; the mobile drawer always renders expanded.
    const effectiveCollapsed = isWide && collapsed;

    const closeMobileDrawer = useCallback(({ restoreFocus = true } = {}) => {
        setMobileOpen(false);
        if (restoreFocus) {
            // Return focus to the hamburger that opened the drawer (WCAG 2.4.3).
            requestAnimationFrame(() => document.getElementById("mobile-nav-trigger")?.focus());
        }
    }, []);

    useEffect(() => {
        const mql = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
        const sync = () => {
            setIsWide(mql.matches);
            // Growing past lg removes the drawer; the sticky rail takes over.
            if (mql.matches) setMobileOpen(false);
        };
        sync();
        mql.addEventListener("change", sync);
        return () => mql.removeEventListener("change", sync);
    }, []);

    useEffect(() => {
        const onToggle = () => setMobileOpen((open) => !open);
        window.addEventListener("cm6311:mobilenavtoggle", onToggle);
        return () => window.removeEventListener("cm6311:mobilenavtoggle", onToggle);
    }, []);

    // Publish open state so the Header trigger keeps aria-expanded in sync.
    useEffect(() => {
        window.dispatchEvent(new CustomEvent("cm6311:mobilenavchange", { detail: { open: mobileOpen } }));
    }, [mobileOpen]);

    // Hash navigation (search results, links elsewhere) dismisses the drawer.
    useEffect(() => {
        const close = () => setMobileOpen(false);
        window.addEventListener("hashchange", close);
        return () => window.removeEventListener("hashchange", close);
    }, []);

    // While the drawer is open: lock body scroll, Escape closes, focus moves in.
    useEffect(() => {
        if (!mobileOpen) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKey = (event) => {
            if (event.key === "Escape") closeMobileDrawer();
        };
        window.addEventListener("keydown", onKey);
        requestAnimationFrame(() => drawerCloseRef.current?.focus());
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", onKey);
        };
    }, [mobileOpen, closeMobileDrawer]);

    // Keyboard focus trap while the drawer is open: Tab cycles inside the panel.
    const onDrawerKeyDown = (event) => {
        if (!drawerMode || !mobileOpen || event.key !== "Tab") return;
        const nodes = drawerRef.current?.querySelectorAll(
            'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!nodes || nodes.length === 0) return;
        const focusable = Array.from(nodes).filter((node) => node.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };

    const rowClass = (isActive) =>
        `flex min-h-9 w-full items-center text-sm font-[450] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${effectiveCollapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2"
        } ${isActive
            ? "bg-[var(--accent-bg)] text-[var(--accent)]"
            : "text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)]"
        }`;

    return (
        <>
            {/* Semi-transparent backdrop behind the mobile drawer. */}
            {drawerMode && mobileOpen && (
                <div className="kardex-backdrop fixed inset-0 z-40 bg-black/45" onClick={() => closeMobileDrawer()} aria-hidden="true" />
            )}
            <aside
                ref={drawerRef}
                aria-label="Sidebar"
                {...(drawerMode ? { role: "dialog", "aria-modal": "true" } : {})}
                onKeyDown={onDrawerKeyDown}
                onTransitionEnd={(event) => {
                    if (event.propertyName === "width") setAnimateWidth(false);
                }}
                onClick={(event) => {
                    // A link/button press inside the drawer means the user navigated — dismiss it,
                    // except for disclosure toggles marked data-keep-drawer-open="true".
                    if (
                        drawerMode &&
                        mobileOpen &&
                        event.target.closest("a, button") &&
                        !event.target.closest('[data-keep-drawer-open="true"]')
                    ) {
                        closeMobileDrawer({ restoreFocus: false });
                    }
                }}
                className={
                    drawerMode
                        ? mobileOpen
                            ? "kardex-shell-sidebar kardex-drawer fixed inset-y-0 left-0 z-50 flex w-[256px] max-w-[85vw] flex-col items-stretch border-r border-[var(--border)] bg-[var(--code-bg)] text-left shadow-[0_18px_50px_rgba(0,0,0,0.35)]"
                            : "hidden"
                        : `kardex-shell-sidebar sticky top-0 flex max-h-svh shrink-0 flex-col items-stretch border-r border-[var(--border)] bg-[var(--code-bg)] text-left ${animateWidth ? "transition-[width] duration-200 " : ""
                        }${effectiveCollapsed ? "w-[56px]" : "w-[256px]"}`
                }
            >
                <div className={effectiveCollapsed ? "flex flex-col items-center gap-1 px-2 pt-3 pb-3" : "flex items-center justify-between gap-2 px-3 pt-3 pb-3"}>
                    <a
                        href="#home"
                        onClick={() => {
                            projectOpenedRef.current = false;
                            selectedProjectIdRef.current = "";
                            setSelectedProject(null);
                            setActive("home");
                        }}
                        aria-label={effectiveCollapsed ? "KARDEX Home" : undefined}
                        title={effectiveCollapsed ? "KARDEX" : undefined}
                        className={`flex h-10 items-center gap-2 rounded px-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${effectiveCollapsed ? "w-full justify-center" : "min-w-0 flex-1"
                            }`}
                    >
                        <img
                            src={effectiveTheme === "vice" ? kardexViceLogo : kardexLogo}
                            alt=""
                            className="h-6 w-6 shrink-0 rounded-sm object-cover"
                        />
                        {!effectiveCollapsed && (
                            <span className="flex min-w-0 items-center gap-1.5">
                                <span
                                    className={`truncate ${
                                        effectiveTheme === "vice"
                                            ? "gta-wordmark text-base leading-none"
                                            : "text-sm font-semibold tracking-wide text-[var(--text-h)]"
                                    }`}
                                >
                                    KARDEX
                                </span>
                                {effectiveTheme === "vice" && (
                                    <span className="shrink-0 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] px-1 py-0.5 text-[9px] font-bold tracking-wider uppercase text-[var(--accent-bright)]">
                                        VICE
                                    </span>
                                )}
                            </span>
                        )}
                    </a>
                    {drawerMode ? (
                        /* Mobile drawer: collapsing is meaningless here, show a close button instead. */
                        <button
                            type="button"
                            ref={drawerCloseRef}
                            onClick={() => closeMobileDrawer()}
                            aria-label="Close navigation menu"
                            title="Close navigation menu"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        >
                            <svg {...iconProps} aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12" />
                            </svg>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={toggleCollapsed}
                            aria-label={effectiveCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                            aria-expanded={!effectiveCollapsed}
                            aria-keyshortcuts={prefs.allowShortcuts ? "[" : undefined}
                            title={
                                effectiveCollapsed
                                    ? prefs.allowShortcuts ? "Expand sidebar ([)" : "Expand sidebar"
                                    : prefs.allowShortcuts ? "Collapse sidebar ([)" : "Collapse sidebar"
                            }
                            className={`flex h-9 shrink-0 items-center justify-center rounded text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${effectiveCollapsed ? "w-full" : "w-9"
                                }`}
                        >
                            {effectiveCollapsed ? (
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
                    )}
                </div>

                <div className="border-t border-[var(--border)]" />

                <nav
                    aria-label={selectedProject ? `${selectedProject.name} navigation` : "Primary"}
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2"
                >
                    {selectedProject ? (
                        effectiveCollapsed ? (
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
                    ) : effectiveCollapsed ? (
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
                            <div>
                                <div className="flex items-center">
                                    <button
                                        type="button"
                                        onClick={() => navigateDashboard("projects", "#projects")}
                                        aria-current={active === "projects" ? "page" : undefined}
                                        className={rowClass(active === "projects")}
                                    >
                                        {projectsIcon}
                                        <span className="flex-1 text-left">Projects</span>
                                    </button>
                                    <button
                                        type="button"
                                        data-keep-drawer-open="true"
                                        onClick={() => setProjectsOpen((o) => !o)}
                                        aria-label={projectsOpen ? "Collapse projects list" : "Expand projects list"}
                                        aria-expanded={projectsOpen}
                                        className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                    >
                                        <svg
                                            {...iconProps}
                                            width={14}
                                            height={14}
                                            aria-hidden="true"
                                            className={projectsOpen ? "" : "-rotate-90"}
                                        >
                                            <path d="m6 9 6 6 6-6" />
                                        </svg>
                                    </button>
                                </div>
                                {projectsOpen && (
                                    <div className="kardex-panel-in py-0.5">
                                        {apiConnected && projectsList.length === 0 ? (
                                            <button
                                                type="button"
                                                onClick={() => setShowCreateProject(true)}
                                                className="flex min-h-9 w-full items-center gap-2 py-2 pr-3 pl-9 text-left text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                            >
                                                <span>+ Create first project</span>
                                            </button>
                                        ) : (
                                            projectsList.map((project) => (
                                                <button
                                                    key={project.id}
                                                    type="button"
                                                    onClick={() => selectProject(project)}
                                                    className="flex min-h-9 w-full items-center gap-2.5 py-2 pr-3 pl-9 text-left text-sm font-[450] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                >
                                                    {projectBoardIcon}
                                                    <span className="truncate">{project.name}</span>
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div>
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
                                className={`flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--text-h)] ${effectiveCollapsed ? "justify-center" : ""}`}
                                title={`${profile.name} (${session.user.email})`}
                            >
                                {/* SPRINT 4 - Display the saved profile picture.
                                    Fall back to initials when no picture is available. */}
                                <span className="relative flex h-6 w-6 shrink-0">
                                    <span
                                        aria-hidden="true"
                                        className="flex h-full w-full items-center justify-center rounded-full bg-[var(--accent-bg)] text-[10px] font-bold text-[var(--accent)]"
                                    >
                                        {profile.picture ? (
                                            <img
                                                src={profile.picture}
                                                alt=""
                                                className="h-full w-full rounded-full object-cover"
                                            />
                                        ) : (
                                            initialsFor(profile.name, "", session.user.email)
                                        )}
                                    </span>
                                    {session.user.emailVerified && (
                                        <VerifiedBadge className="absolute -bottom-1 -right-1 h-3 w-3 ring-1 ring-[var(--code-bg)]" />
                                    )}
                                </span>
                                {effectiveCollapsed ? (
                                    <span className="sr-only">{profile.name}</span>
                                ) : (
                                    <span className="min-w-0 flex-1 truncate font-medium">
                                        {profile.name}
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setLogoutConfirmOpen(true)}
                                title={effectiveCollapsed ? "Log out" : undefined}
                                aria-label={effectiveCollapsed ? "Log out" : undefined}
                                className={rowClass(false)}
                            >
                                {logOutIcon}
                                {effectiveCollapsed ? <span className="sr-only">Log out</span> : "Log out"}
                            </button>
                        </>
                    ) : (
                        <a
                            href="#login"
                            title={effectiveCollapsed ? "Sign in" : undefined}
                            aria-label={effectiveCollapsed ? "Sign in" : undefined}
                            className={rowClass(false)}
                        >
                            {logInIcon}
                            {effectiveCollapsed ? <span className="sr-only">Sign in</span> : "Sign in"}
                        </a>
                    )}

                    <a
                        href="#preferences"
                        onClick={() => {
                            projectOpenedRef.current = false;
                            setSelectedProject(null);
                            setActive("preferences");
                        }}
                        title={effectiveCollapsed ? "Preferences" : undefined}
                        aria-label={effectiveCollapsed ? "Preferences" : undefined}
                        aria-current={active === "preferences" ? "page" : undefined}
                        className={rowClass(active === "preferences")}
                    >
                        {preferencesIcon}
                        {effectiveCollapsed ? <span className="sr-only">Preferences</span> : "Preferences"}
                    </a>

                    {effectiveTheme !== "vice" && (
                        <button
                            type="button"
                            onClick={toggleTheme}
                            title={effectiveCollapsed ? (isDarkLikeTheme(effectiveTheme) ? "Light theme" : "Dark theme") : undefined}
                            aria-label={effectiveCollapsed ? (isDarkLikeTheme(effectiveTheme) ? "Light theme" : "Dark theme") : undefined}
                            className={rowClass(false)}
                        >
                            {isDarkLikeTheme(effectiveTheme) ? (
                                <svg {...iconProps} aria-hidden="true">
                                    <circle cx="12" cy="12" r="4" />
                                    <path d="M12 2v2M12 20v2m-7.07-15.07 1.41 1.41m11.32 11.32 1.41-1.41M2 12h2m16 0h2m-15.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41" />
                                </svg>
                            ) : (
                                <svg {...iconProps} aria-hidden="true">
                                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                                </svg>
                            )}
                            {effectiveCollapsed ? (
                                <span className="sr-only">{isDarkLikeTheme(effectiveTheme) ? "Light theme" : "Dark theme"}</span>
                            ) : isDarkLikeTheme(effectiveTheme) ? (
                                "Light theme"
                            ) : (
                                "Dark theme"
                            )}
                        </button>
                    )}
                </div>
            </aside>
            {showCreateProject && (
                <CreateProjectDialog
                    onCreate={handleCreateProject}
                    onClose={() => setShowCreateProject(false)}
                />
            )}
            {logoutConfirmOpen && (
                <LogoutConfirmDialog
                    user={session?.user}
                    onConfirm={async () => {
                        await logout();
                        setSession(null);
                        setLogoutConfirmOpen(false);
                        window.location.hash = "#login";
                    }}
                    onClose={() => setLogoutConfirmOpen(false)}
                />
            )}
        </>
    );
}

export default Menu;