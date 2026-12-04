import { useCallback, useEffect, useRef, useState } from "react";
import {
    API_BASE,
    authHeaders,
    getRecentLogins,
    getSavedAccounts,
    getSession,
    isSessionRemembered,
    logout,
    removeRecentLogin,
    removeSavedAccount,
    resendVerification,
    updateSessionUser,
    verifyAndSwitchAccount,
} from "../api/auth";
import { notify } from "../utils/toasts";
import LogoutConfirmDialog from "./LogoutConfirmDialog";
// SPRINT 4 - Shared profile picture component.
import UserAvatar from "./UserAvatar";
import { formatDateTime } from "../utils/formatDate";
import { DESKTOP_BREAKPOINT_QUERY, isMac, shortcutAria, shortcutLabel } from "../utils/platform";
import { openShortcutsModal } from "../utils/shortcuts";
import { getSessionIdentity, saveUserProfile, usePreferences, useUserProfile } from "../utils/preferences";
import { getProfile } from "../api/profile";
import NotificationsBell from "./notifications/NotificationsBell";
import { initialsFor } from "../utils/assignees";
import { describeSessionMode } from "../utils/sessionStatus";
import { recordProjectVisit } from "../utils/recentProjects";
import VerifiedBadge from "./ui/VerifiedBadge";

// Context header for the content column (right of the sidebar).
// Not a primary navigation bar: primary navigation lives in Menu.jsx. This bar
// shows where the user is, what the page is for, a workspace search box (inline
// + ⌘K / Ctrl+K on lg+, icon-toggled full-width search row below lg), today's
// date (task scheduling context), and the user profile account menu.

const pageMeta = {
    home: { crumb: "Home", blurb: "Workspace overview." },
    setup: { crumb: "Workspace Setup", blurb: "Create your first project to get started." },
    login: { crumb: "Login", blurb: "Sign in to KARDEX." },
    projects: { crumb: "Projects", blurb: "All projects in this workspace." },
    archived: { crumb: "Archived", blurb: "Archived projects you can restore anytime." },
    prompts: { crumb: "Prompt Library", blurb: "Prompts and AI context saved on this project's tasks." },
    taskarchive: { crumb: "Archived Tasks", blurb: "Finished tasks hidden from this project's board." },
    allprompts: { crumb: "Prompt Library", blurb: "Prompts saved on the tasks of all your projects." },
    kanban: { crumb: "Kanban Board", blurb: "Organise tasks across workflow stages." },
    personalcalendar: { crumb: "Calendar", blurb: "Your assigned tasks and upcoming deadlines across projects." },
    members: { crumb: "Members", blurb: "Manage project members and their roles." },
    memberprofile: { crumb: "Member Profile", blurb: "View member details and assigned tasks." },
    invitations: { crumb: "Invitations", blurb: "Projects that have invited you to collaborate." },
    activity: { crumb: "Activity", blurb: "Everything that's happened across your projects." },
    tasksitems: { crumb: "Tasks Items", blurb: "Tasks currently on the board." },
    tasksdue: { crumb: "Tasks Due", blurb: "Scheduled task dates." },
    // SPRINT 4 - Personal profile settings page.
    myprofile: { crumb: "My Profile", blurb: "Manage your personal information and account settings." },
    preferences: { crumb: "Preferences", blurb: "Accessibility, shortcuts, and Kanban board display." },
};

const baseSearchableItems = [
    { id: "home", label: "Home", href: "#home", category: "Page", blurb: "Workspace overview" },
    { id: "projects", label: "Projects", href: "#projects", category: "Page", blurb: "All projects in this workspace" },
    { id: "archived", label: "Archived Projects", href: "#archived", category: "Page", blurb: "View and restore archived projects" },
    { id: "prompts", label: "Prompt Library", href: "#prompts", category: "Page", blurb: "Prompts saved on this project's tasks" },
    { id: "taskarchive", label: "Archived Tasks", href: "#taskarchive", category: "Page", blurb: "Archived tasks of this project" },
    { id: "allprompts", label: "Prompt Library (all projects)", href: "#allprompts", category: "Page", blurb: "Prompts from all your projects" },
    { id: "kanban", label: "Kanban Board", href: "#kanban", category: "Board", blurb: "Drag tasks across To Do, In Progress, Review, Done" },
    { id: "personalcalendar", label: "Calendar", href: "#personalcalendar", category: "Calendar", blurb: "Your assigned tasks and upcoming deadlines across projects" },
    { id: "members", label: "Members", href: "#members", category: "Team", blurb: "Manage project members and roles" },
    { id: "invitations", label: "Invitations", href: "#invitations", category: "Page", blurb: "Projects that have invited you to collaborate" },
    { id: "activity", label: "Activity", href: "#activity", category: "Page", blurb: "Everything that's happened across your projects" },
    { id: "tasksitems", label: "Tasks Items", href: "#tasksitems", category: "Board", blurb: "Tasks currently on the board" },
    { id: "tasksdue", label: "Tasks Due", href: "#tasksdue", category: "Calendar", blurb: "Scheduled task dates" },
    // SPRINT 4 - Searchable personal profile settings.
    { id: "myprofile", label: "My Profile", href: "#myprofile", category: "Settings", blurb: "Manage personal information and profile picture" },
    { id: "preferences", label: "Preferences", href: "#preferences", category: "Settings", blurb: "Contrast themes, keyboard shortcuts, layout width" },
];


const QUICK_STATUSES = [
    { emoji: "🎯", text: "Focusing on sprint" },
    { emoji: "🛠️", text: "Reviewing PRs" },
    { emoji: "📅", text: "In standup" },
    { emoji: "🏖️", text: "Out of office" },
];

const pad2 = (n) => String(n).padStart(2, "0");

const menuItemClass =
    "flex min-h-9 w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

/**
 * Presentational workspace search field shared by both responsive Header slots:
 * the inline top-bar input (lg+) and the togglable full-width row (< lg), so
 * mobile/tablet users get the same input, results panel, and clear button as
 * desktop. All state lives in Header; this is module-level (not re-created per
 * render) so the focused input never remounts while typing.
 */
function SearchField({
    inputId,
    desktop = false,
    query,
    setQuery,
    open,
    setOpen,
    matches,
    trimmedQuery,
    allowShortcuts,
    onSubmit,
    onNavigate,
    inputRef,
    wrapRef,
}) {
    return (
        <div ref={wrapRef} className="relative">
            <form
                role="search"
                aria-label="Workspace search"
                onSubmit={onSubmit}
                className="relative"
            >
                <label
                    htmlFor={inputId}
                    className="sr-only"
                >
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
                    id={inputId}
                    ref={inputRef}
                    type="search"
                    aria-keyshortcuts={allowShortcuts ? shortcutAria : undefined}
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    placeholder="Search tasks, projects…"
                    className={`min-h-9 ${desktop ? "w-48 sm:w-64 md:w-72" : "w-full"} rounded-sm border border-[var(--border-strong)] bg-[var(--code-bg)] pl-8 text-[13px] text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:bg-[var(--bg)] [&::-webkit-search-cancel-button]:hidden ${query || (desktop && allowShortcuts) ? "pr-14" : "pr-3"} ${focusRing}`}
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
                        className={`absolute top-1/2 right-1 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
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
                    // The ⌘K hint chip only makes sense on the keyboard-reachable
                    // desktop input; the mobile row omits it.
                    desktop &&
                    allowShortcuts && (
                        <kbd
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-sm border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--text)]"
                        >
                            {shortcutLabel}
                        </kbd>
                    )
                )}
            </form>

            {open && trimmedQuery.length > 0 && (
                <div
                    role="region"
                    aria-label="Search results"
                    className="kardex-popover-in absolute top-full right-0 left-0 z-20 mt-1.5 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--code-bg)] shadow-[var(--shadow)]"
                >
                    {matches.length > 0 ? (
                        <ul className="m-0 list-none p-0">
                            {matches.map((item) => (
                                <li
                                    key={item.id}
                                    className="border-b border-[var(--border)] last:border-b-0"
                                >
                                    <a
                                        href={item.href}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            onNavigate(item);
                                        }}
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
                        <p
                            role="status"
                            className="px-3 py-2.5 text-left text-xs text-[var(--text)]"
                        >
                            No results for “{trimmedQuery}”.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

function Header({ page, currentUserRole }) {
    const [prefs] = usePreferences();
    const [profile, updateProfile] = useUserProfile();

    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    // Below lg the inline search input is hidden; this toggles the full-width
    // search row revealed by the header search button (see mobileSearchOpen row).
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const [dbProjects, setDbProjects] = useState([]);
    const [isMemberProfile, setIsMemberProfile] = useState(false);
    const [loadedProjectRole, setLoadedProjectRole] = useState("");

    // Mobile sidebar drawer mirror: Menu.jsx owns the drawer, this header owns
    // the hamburger trigger; they sync through custom window events.
    const [mobileNavOpen, setMobileNavOpen] = useState(false);

    useEffect(() => {
        const onMobileNavChange = (event) => setMobileNavOpen(Boolean(event?.detail?.open));
        window.addEventListener("cm6311:mobilenavchange", onMobileNavChange);
        return () => window.removeEventListener("cm6311:mobilenavchange", onMobileNavChange);
    }, []);

    const toggleMobileNav = () => window.dispatchEvent(new Event("cm6311:mobilenavtoggle"));

    const loadSearchProjects = useCallback(async (signal) => {
        if (!getSession()?.token) {
            setDbProjects([]);
            return;
        }
        try {
            const response = await fetch(`${API_BASE}/api/projects`, {
                headers: authHeaders(),
                signal,
            });
            const json = await response.json();
            if (response.ok && json.ok && Array.isArray(json.data)) {
                setDbProjects(
                    json.data.map((p) => ({
                        id: p.id,
                        label: p.name,
                        href: "#kanban",
                        projectName: p.name,
                        category: "Project",
                        blurb: p.description || `Kanban board & tasks for ${p.name}`,
                    }))
                );
            }
        } catch (err) {
            if (err.name !== "AbortError") {
                // fall back to static list when server is offline
            }
        }
    }, []);

    useEffect(() => {
        let controller = new AbortController();
        queueMicrotask(() => {
            if (!controller.signal.aborted) loadSearchProjects(controller.signal);
        });
        const onRefresh = () => {
            controller.abort();
            controller = new AbortController();
            loadSearchProjects(controller.signal);
        };
        window.addEventListener("projectschange", onRefresh);
        window.addEventListener("sessionchange", onRefresh);
        return () => {
            controller.abort();
            window.removeEventListener("projectschange", onRefresh);
            window.removeEventListener("sessionchange", onRefresh);
        };
    }, [loadSearchProjects]);

    // Hydrate profile photo, handle, and bio from MongoDB whenever the signed-in session changes.
    useEffect(() => {
        let cancelled = false;
        const syncServerProfile = async () => {
            const identity = getSessionIdentity();
            if (!getSession()?.token || !identity?.id) return;
            try {
                const savedProfile = await getProfile();
                if (cancelled || !savedProfile) return;
                const currentIdentity = getSessionIdentity();
                if (!currentIdentity?.id || String(currentIdentity.id) !== String(savedProfile.id)) {
                    return;
                }
                saveUserProfile({
                    name: savedProfile.name,
                    handle: savedProfile.handle || "",
                    bio: savedProfile.bio || "",
                    picture: savedProfile.picture || "",
                });
                const currentSession = getSession();
                if (
                    currentSession?.user &&
                    Boolean(currentSession.user.emailVerified) !== Boolean(savedProfile.emailVerified)
                ) {
                    updateSessionUser({ emailVerified: Boolean(savedProfile.emailVerified) });
                }
            } catch {
                // Keep locally cached profile when offline or unavailable.
            }
        };
        syncServerProfile();
        window.addEventListener("sessionchange", syncServerProfile);
        return () => {
            cancelled = true;
            window.removeEventListener("sessionchange", syncServerProfile);
        };
    }, []);

    const [profileOpen, setProfileOpen] = useState(false);
    const [activePanel, setActivePanel] = useState(null); // null | "status" | "switch"
    const [statusDraftEmoji, setStatusDraftEmoji] = useState(profile.statusEmoji || "");
    const [statusDraftText, setStatusDraftText] = useState(profile.statusText || "");
    const [savedAccounts, setSavedAccounts] = useState(() => getSavedAccounts());
    // Which storage tier holds g10.session: localStorage = 30-day session,
    // sessionStorage = ends when the tab closes. Label shown in the account menu.
    const [sessionMode, setSessionMode] = useState(() =>
        describeSessionMode({ signedIn: Boolean(getSession()), remembered: isSessionRemembered() })
    );
    const [recentUsers, setRecentUsers] = useState([]);
    const [activeProjectName, setActiveProjectName] = useState(
        () => localStorage.getItem("activeProjectName") || ""
    );
    const [switchingEmail, setSwitchingEmail] = useState("");
    const [switchError, setSwitchError] = useState("");
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
    const [emailVerified, setEmailVerified] = useState(() => getSession()?.user?.emailVerified !== false);
    const [verifyDismissed, setVerifyDismissed] = useState(false);
    const [resendBusy, setResendBusy] = useState(false);

    useEffect(() => {
        const syncVerified = () => {
            const session = getSession();
            setEmailVerified(!session?.token || session?.user?.emailVerified !== false);
        };
        window.addEventListener("sessionchange", syncVerified);
        return () => window.removeEventListener("sessionchange", syncVerified);
    }, []);

    const inputRef = useRef(null);
    const searchWrapRef = useRef(null);
    // Mobile/tablet (< lg) search row refs: the input itself, its outside-click
    // wrapper, and the toggle button (Escape returns focus there, WCAG 2.4.3).
    const mobileInputRef = useRef(null);
    const mobileSearchWrapRef = useRef(null);
    const mobileSearchBtnRef = useRef(null);
    const profileWrapRef = useRef(null);
    const profileBtnRef = useRef(null);

    useEffect(() => {
        if (page !== "kanban") return undefined;
        const syncProjectName = () => {
            setActiveProjectName(localStorage.getItem("activeProjectName") || "");
        };
        queueMicrotask(syncProjectName);
        window.addEventListener("activeprojectchange", syncProjectName);
        window.addEventListener("storage", syncProjectName);
        return () => {
            window.removeEventListener("activeprojectchange", syncProjectName);
            window.removeEventListener("storage", syncProjectName);
        };
    }, [page]);

    // Detect when the member profile opens or closes.
    useEffect(() => {
        if (page !== "members") {
            return;
        }

        let cancelled = false;
        const checkMemberProfile = () => {
            if (cancelled) return;
            const profileIsOpen =
                document.querySelector(".member-profile-page") !== null;
            setIsMemberProfile(profileIsOpen);
        };

        queueMicrotask(checkMemberProfile);

        const observer = new MutationObserver(checkMemberProfile);

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        return () => {
            cancelled = true;
            observer.disconnect();
        };
    }, [page]);

    // Read the selected project and ask the backend for the signed-in user's role.
    useEffect(() => {
        if (page !== "members") return;

        let controller;

        const loadProjectRole = async () => {
            controller?.abort();
            controller = new AbortController();

            let projectId;
            try {
                projectId = localStorage.getItem("activeProjectId") || "";
            } catch {
                projectId = "";
            }
            if (!projectId) {
                setLoadedProjectRole("");
                return;
            }

            try {
                const response = await fetch(
                    `${API_BASE}/api/projects/${encodeURIComponent(projectId)}/members`,
                    { headers: authHeaders(), signal: controller.signal }
                );
                if (!response.ok) throw new Error("Could not load project members");

                const result = await response.json();
                if (!result.ok || !Array.isArray(result.data)) return;

                const actorEmail = (getSession()?.user?.email || "").toLowerCase();
                if (!actorEmail) {
                    setLoadedProjectRole("");
                    return;
                }
                const signedInMember = result.data.find(
                    (member) => member.email?.toLowerCase() === actorEmail
                );
                setLoadedProjectRole(signedInMember?.role || "");
            } catch (error) {
                if (error.name !== "AbortError") {
                    setLoadedProjectRole("");
                }
            }
        };

        queueMicrotask(loadProjectRole);
        window.addEventListener("focus", loadProjectRole);
        window.addEventListener("storage", loadProjectRole);
        window.addEventListener("hashchange", loadProjectRole);
        window.addEventListener("activeprojectchange", loadProjectRole);

        return () => {
            controller?.abort();
            window.removeEventListener("focus", loadProjectRole);
            window.removeEventListener("storage", loadProjectRole);
            window.removeEventListener("hashchange", loadProjectRole);
            window.removeEventListener("activeprojectchange", loadProjectRole);
        };
    }, [page]);

    const isProjectOwner = String(currentUserRole || loadedProjectRole).toLowerCase() === "owner";

    const meta = page === "members" && isMemberProfile
        ? pageMeta.memberprofile
        : page === "members"
            ? {
                ...pageMeta.members,
                blurb: isProjectOwner
                    ? "Manage project members and their roles."
                    : "View project members and their roles."
            }
            : page === "kanban"
                ? { ...pageMeta.kanban, crumb: activeProjectName || "Project" }
                : pageMeta[page] || pageMeta.home;

    useEffect(() => {
        // ⌘K/Ctrl+K mirrors the App-level shortcut policy: on mobile layouts
        // (< lg) it only fires when the 'Keyboard shortcuts on mobile'
        // accessibility preference is enabled.
        const desktopQuery = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
        const shortcutsActive = () =>
            prefs.allowShortcuts && (desktopQuery.matches || prefs.mobileShortcuts);
        const onKeyDown = (e) => {
            if (shortcutsActive()) {
                const hasModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
                if (hasModifier && !e.altKey && e.key.toLowerCase() === "k") {
                    e.preventDefault();
                    setProfileOpen(false);
                    if (!desktopQuery.matches) {
                        // Below lg the inline input is display:none — open the
                        // full-width mobile search row instead; an effect focuses it.
                        setOpen(false);
                        setMobileSearchOpen(true);
                    } else {
                        inputRef.current?.focus();
                        setOpen(true);
                    }
                    return;
                }
            }
            if (e.key === "Escape") {
                if (logoutConfirmOpen) return;
                if (mobileSearchOpen) {
                    // Close the mobile search row, clear the draft query, and
                    // return focus to the toggle that opened it (WCAG focus mgmt).
                    setMobileSearchOpen(false);
                    setQuery("");
                    setOpen(false);
                    mobileSearchBtnRef.current?.focus();
                    return;
                }
                setOpen(false);
                if (profileOpen) {
                    setProfileOpen(false);
                    setActivePanel(null);
                    profileBtnRef.current?.focus();
                }
            }
        };

        const onMouseDown = (e) => {
            if (
                searchWrapRef.current &&
                !searchWrapRef.current.contains(e.target) &&
                !mobileSearchWrapRef.current?.contains(e.target)
            ) {
                setOpen(false);
            }
            // Dismiss the mobile search row on outside click; skip the toggle
            // button so its own click handler stays the single source of truth.
            if (
                mobileSearchOpen &&
                mobileSearchWrapRef.current &&
                !mobileSearchWrapRef.current.contains(e.target) &&
                !mobileSearchBtnRef.current?.contains(e.target)
            ) {
                setMobileSearchOpen(false);
            }
            if (profileWrapRef.current && !profileWrapRef.current.contains(e.target)) {
                setProfileOpen(false);
                setActivePanel(null);
            }
        };

        window.addEventListener("keydown", onKeyDown);
        document.addEventListener("mousedown", onMouseDown);

        return () => {
            window.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("mousedown", onMouseDown);
        };
    }, [prefs.allowShortcuts, prefs.mobileShortcuts, profileOpen, mobileSearchOpen, logoutConfirmOpen]);

    // dbProjects comes from the now-scoped GET /api/projects, so an empty
    // array genuinely means this account has no projects to search for yet.
    const searchableItems = [...baseSearchableItems, ...dbProjects];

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

    const navigateToSearchItem = (item) => {
        if (item.projectName) {
            recordProjectVisit(item.id, item.projectName);
        }
        window.location.hash = item.href;
        setOpen(false);
        // Navigating also dismisses the mobile search row (WCAG 3.2.x: leaving
        // the search context should not leave an orphaned open panel).
        setMobileSearchOpen(false);
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();

        if (matches.length > 0) {
            navigateToSearchItem(matches[0]);
        }
    };

    // Open/close the mobile (< lg) search row. Closing clears the draft query so
    // the next open starts fresh; the ⌘K hint and kbd chip are desktop-only.
    const toggleMobileSearch = () => {
        const next = !mobileSearchOpen;
        if (!next) setQuery("");
        setMobileSearchOpen(next);
        setOpen(false);
    };

    // Move focus into the mobile search input as soon as the row opens (pointer
    // users go straight to typing; keyboard users keep focus context).
    useEffect(() => {
        if (mobileSearchOpen) {
            mobileInputRef.current?.focus();
        }
    }, [mobileSearchOpen]);

    const toggleProfileMenu = () => {
        setProfileOpen((prev) => {
            const next = !prev;
            if (next) {
                setStatusDraftEmoji(profile.statusEmoji || "");
                setStatusDraftText(profile.statusText || "");
                setActivePanel(null);
                setOpen(false);
            } else {
                setActivePanel(null);
            }
            return next;
        });
    };

    const handleSaveStatus = (e) => {
        e.preventDefault();
        updateProfile({
            statusEmoji: statusDraftEmoji,
            statusText: statusDraftText,
        });
        setActivePanel(null);
    };

    const handleClearStatus = () => {
        setStatusDraftEmoji("");
        setStatusDraftText("");
        updateProfile({ statusEmoji: "", statusText: "" });
        setActivePanel(null);
    };


    useEffect(() => {
        const syncSaved = () => {
            setSavedAccounts(getSavedAccounts());
            setRecentUsers(getRecentLogins(5));
            setSessionMode(
                describeSessionMode({ signedIn: Boolean(getSession()), remembered: isSessionRemembered() })
            );
        };
        const onStorage = (e) => {
            if (
                !e.key ||
                e.key === "g10.session" ||
                e.key === "g10.savedAccounts" ||
                e.key === "g10.recentLogins" ||
                e.key.startsWith("cm6311_user_profile:")
            ) {
                syncSaved();
            }
        };
        window.addEventListener("sessionchange", syncSaved);
        // SPRINT 4 - Refresh account pictures after profile updates.
        window.addEventListener("profilechange", syncSaved);
        window.addEventListener("storage", onStorage);
        return () => {
            window.removeEventListener("sessionchange", syncSaved);
            window.removeEventListener("profilechange", syncSaved);
            window.removeEventListener("storage", onStorage);
        };
    }, []);

    const navigateFromMenu = (hash) => {
        setProfileOpen(false);
        setActivePanel(null);
        setSwitchError("");
        window.location.hash = hash;
    };

    const handleSwitchSaved = async (targetEmail) => {
        setSwitchingEmail(targetEmail);
        setSwitchError("");
        try {
            const result = await verifyAndSwitchAccount(targetEmail);
            setSwitchingEmail("");
            if (result.ok) {
                setProfileOpen(false);
                setActivePanel(null);
            } else {
                // Saved JWT expired or missing — send user to #login prefilled for re-auth.
                setProfileOpen(false);
                setActivePanel(null);
                window.location.assign(`#login?email=${encodeURIComponent(targetEmail)}`);
            }
        } catch {
            setSwitchingEmail("");
            setSwitchError("Could not switch accounts right now.");
        }
    };

    const now = new Date();

    const isoDate = `${now.getFullYear()}-${pad2(
        now.getMonth() + 1
    )}-${pad2(now.getDate())}`;

    const dateLabel = now.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return (
        <>
        <header className="kardex-shell-header sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-2 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 sm:gap-x-4 sm:px-6 md:px-8">
            {/* Hamburger trigger for the mobile sidebar drawer (Menu.jsx).
                Only shown below lg; at lg+ the persistent rail is visible. */}
            <button
                type="button"
                id="mobile-nav-trigger"
                onClick={toggleMobileNav}
                aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
                aria-expanded={mobileNavOpen}
                aria-haspopup="dialog"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] lg:hidden"
            >
                <svg
                    width={18}
                    height={18}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    {mobileNavOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M3 6h18M3 12h18M3 18h18" />}
                </svg>
            </button>
            {/* flex-1 + min-w-0 + nowrap: the breadcrumb group absorbs width
                loss (blurb truncates) so the fixed-size right group never
                wraps to its own flex line — resizing the window between
                ~1024–1200px no longer flips the header to two rows. */}
            <div className="flex min-w-0 flex-1 items-center gap-x-3 gap-y-1 text-left">
                <nav aria-label="Breadcrumb" className="min-w-0 shrink">
                    <span
                        aria-current="page"
                        className="block truncate text-sm font-semibold text-[var(--text-h)]"
                    >
                        {meta.crumb}
                    </span>
                </nav>

                <span
                    aria-hidden="true"
                    className="hidden h-4 w-px shrink-0 bg-[var(--border)] sm:block"
                />

                <p className="hidden min-w-0 truncate text-[13px] text-[var(--text)] sm:block">
                    {meta.blurb}
                </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-4">
                {/* Workspace search (lg+). Below lg the same search is reachable via
                    the icon toggle beside it, revealing a full-width row under the header. */}
                <div className="hidden lg:block">
                    <SearchField
                        inputId="header-search-input"
                        desktop
                        query={query}
                        setQuery={setQuery}
                        open={open}
                        setOpen={setOpen}
                        matches={matches}
                        trimmedQuery={trimmedQuery}
                        allowShortcuts={prefs.allowShortcuts}
                        onSubmit={handleSearchSubmit}
                        onNavigate={navigateToSearchItem}
                        inputRef={inputRef}
                        wrapRef={searchWrapRef}
                    />
                </div>

                {/* Mobile/tablet (< lg) search toggle — the inline input above is
                    display:none there, so this button owns search access below lg. */}
                <button
                    type="button"
                    ref={mobileSearchBtnRef}
                    onClick={toggleMobileSearch}
                    aria-label={mobileSearchOpen ? "Close workspace search" : "Open workspace search"}
                    aria-expanded={mobileSearchOpen}
                    aria-controls={mobileSearchOpen ? "mobile-search-row" : undefined}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] lg:hidden"
                >
                    <svg
                        width={18}
                        height={18}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        {mobileSearchOpen ? (
                            <path d="M18 6 6 18M6 6l12 12" />
                        ) : (
                            <>
                                <circle cx="11" cy="11" r="7" />
                                <path d="m20 20-3.5-3.5" />
                            </>
                        )}
                    </svg>
                </button>

                <div className="hidden shrink-0 items-baseline gap-2 sm:flex">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text)]">
                        Today
                    </span>

                    <time
                        dateTime={isoDate}
                        className="text-[13px] font-[450] tabular-nums text-[var(--text-h)]"
                    >
                        {dateLabel}
                    </time>
                </div>

                {getSession()?.token && !emailVerified && !verifyDismissed && (
                    <div className="hidden items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] pl-2.5 pr-1 py-0.5 sm:inline-flex">
                        <button
                            type="button"
                            disabled={resendBusy}
                            onClick={async () => {
                                setResendBusy(true);
                                try {
                                    const res = await resendVerification();
                                    if (res?.alreadyVerified) {
                                        updateSessionUser({ emailVerified: true });
                                        notify("Your email is already verified.", "success");
                                    } else {
                                        notify("Verification email sent! Check your inbox.", "info");
                                    }
                                } catch (err) {
                                    notify(err.message || "Could not resend verification email.", "error");
                                } finally {
                                    setResendBusy(false);
                                }
                            }}
                            className="min-h-7 cursor-pointer text-[11px] font-semibold text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
                        >
                            {resendBusy ? "Sending…" : "Verify email"}
                        </button>
                        <button
                            type="button"
                            onClick={() => setVerifyDismissed(true)}
                            aria-label="Dismiss email verification reminder"
                            className="flex h-6 w-6 items-center justify-center rounded-full text-xs text-[var(--accent)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        >
                            ×
                        </button>
                    </div>
                )}

                <NotificationsBell />
                {/* User Profile Picture Icon & Account Dropdown */}
                <div ref={profileWrapRef} className="relative">
                    <button
                        ref={profileBtnRef}
                        type="button"
                        onClick={toggleProfileMenu}
                        aria-label="User account menu"
                        aria-haspopup="dialog"
                        aria-expanded={profileOpen}
                        aria-controls={profileOpen ? "header-account-dialog" : undefined}
                        title={`${profile.name} (@${profile.handle})`}
                        className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--accent-bg)] text-[var(--accent)] transition-colors hover:border-[var(--accent)] ${focusRing}`}
                    >
                      {/* SPRINT 4 - Display the saved personal profile picture.
                        Fall back to initials when no profile picture is available.
                        The account menu and status indicator remain unchanged. */}
                    {profile.picture ? (
                        <img
                            src={profile.picture}
                            alt=""
                            aria-hidden="true"
                            className="h-full w-full rounded-full object-cover"
                        />
                    ) : (
                        <span
                            aria-hidden="true"
                            className="text-[13px] font-bold leading-none tracking-wide"
                        >
                            {initialsFor(profile.name)}
                        </span>
                    )}

                    {(profile.statusEmoji || profile.statusText) && (
                        <span
                            aria-hidden="true"
                            className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[10px] leading-none"
                        >
                            {profile.statusEmoji || "•"}
                        </span>
                    )}

                    {/* Telegram-style verified-email check, kept on the opposite
                        corner so it never collides with the status indicator. */}
                    {emailVerified && (
                        <VerifiedBadge className="absolute -left-0.5 -bottom-0.5 h-4 w-4 ring-2 ring-[var(--bg)]" />
                    )}
                                                
                    </button>

                    {profileOpen && (
                        <div
                            id="header-account-dialog"
                            role="dialog"
                            aria-label="Account menu"
                            className="kardex-popover-in absolute top-full right-0 z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--code-bg)] text-left shadow-[var(--shadow)]"
                        >
                            {/* Top Identity Block */}
                            <div className="border-b border-[var(--border)] px-4 py-3.5">
                                <p className="truncate text-[15px] font-bold leading-snug text-[var(--text-h)]">
                                    {profile.name}
                                </p>
                                <p className="truncate text-sm text-[var(--text)]">@{profile.handle}</p>
                                {profile.email && (
                                    <p className="mt-0.5 truncate text-xs text-[var(--text)]">
                                        {profile.email}
                                    </p>
                                )}
                                <p className="mt-1 text-xs text-[var(--text)]">
                                    Last login:{" "}
                                    {profile.lastLoginAt ? (
                                        <time dateTime={profile.lastLoginAt} className="tabular-nums text-[var(--text-h)]">
                                            {formatDateTime(profile.lastLoginAt)}
                                        </time>
                                    ) : (
                                        <span>Not recorded</span>
                                    )}
                                </p>
                                {sessionMode && (
                                    <p className="mt-1 text-xs text-[var(--text)]">{sessionMode}</p>
                                )}
                                {(profile.statusEmoji || profile.statusText) && (
                                    <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text-h)]">
                                        {profile.statusEmoji && <span aria-hidden="true">{profile.statusEmoji}</span>}
                                        <span className="truncate">{profile.statusText}</span>
                                    </p>
                                )}
                            </div>

                            {/* Middle Actions */}
                            <div className="border-b border-[var(--border)] py-1.5">
                                <button
                                    type="button"
                                    aria-expanded={activePanel === "status"}
                                    onClick={() => setActivePanel((p) => (p === "status" ? null : "status"))}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <circle cx="12" cy="12" r="9" />
                                        <path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2" />
                                        <circle cx="9.2" cy="10" r="0.8" fill="currentColor" />
                                        <circle cx="14.8" cy="10" r="0.8" fill="currentColor" />
                                    </svg>
                                    <span>Set status</span>
                                </button>

                                {activePanel === "status" && (
                                    <form
                                        onSubmit={handleSaveStatus}
                                        className="kardex-panel-in mx-3 my-1.5 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"
                                    >
                                        <div className="grid grid-cols-1 gap-1">
                                            {QUICK_STATUSES.map((item) => (
                                                <button
                                                    key={item.text}
                                                    type="button"
                                                    onClick={() => {
                                                        setStatusDraftEmoji(item.emoji);
                                                        setStatusDraftText(item.text);
                                                    }}
                                                    className={`flex min-h-7 items-center gap-2 rounded px-2 py-1 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
                                                >
                                                    <span aria-hidden="true">{item.emoji}</span>
                                                    <span className="truncate">{item.text}</span>
                                                </button>
                                            ))}
                                        </div>
                                        <div>
                                            <label htmlFor="header-status-input" className="sr-only">
                                                Custom status message
                                            </label>
                                            <input
                                                id="header-status-input"
                                                type="text"
                                                value={statusDraftText}
                                                onChange={(e) => setStatusDraftText(e.target.value)}
                                                placeholder="What's your status?"
                                                maxLength={60}
                                                className={`min-h-8 w-full rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 text-xs text-[var(--text-h)] placeholder:text-[var(--text)] ${focusRing}`}
                                            />
                                        </div>
                                        <div className="flex items-center justify-end gap-2">
                                            <button
                                                type="button"
                                                onClick={handleClearStatus}
                                                className={`min-h-7 rounded px-2 text-xs text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                                            >
                                                Clear
                                            </button>
                                            <button
                                                type="submit"
                                                className={`min-h-7 rounded bg-[var(--accent)] px-2.5 text-xs font-semibold text-[var(--bg)] ${focusRing}`}
                                            >
                                                Save
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {/* SPRINT 4 - Open the dedicated profile settings page. */}
                                <button
                                    type="button"
                                    onClick={() => navigateFromMenu("#myprofile")}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <circle cx="12" cy="12" r="9" />
                                        <circle cx="12" cy="9.5" r="2.7" />
                                        <path d="M7.2 18.2c1.2-2 2.9-3 4.8-3s3.6 1 4.8 3" />
                                    </svg>
                                    <span>Edit profile</span>
                                </button>


                                <button
                                    type="button"
                                    aria-expanded={activePanel === "switch"}
                                    onClick={() => {
                                        setSwitchError("");
                                        setActivePanel((p) => (p === "switch" ? null : "switch"));
                                    }}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <path d="M16 3l4 4-4 4" />
                                        <path d="M20 7H4" />
                                        <path d="M8 21l-4-4 4-4" />
                                        <path d="M4 17h16" />
                                    </svg>
                                    <span>Switch user</span>
                                </button>

                                {activePanel === "switch" && (() => {
                                    const currentEmail = (profile.email || "").trim().toLowerCase();
                                    const otherSaved = savedAccounts.filter(
                                        (acct) => (acct.user?.email || "").trim().toLowerCase() !== currentEmail
                                    );
                                    const savedEmails = new Set(
                                        savedAccounts.map((acct) => (acct.user?.email || "").trim().toLowerCase())
                                    );
                                    const otherRecent = recentUsers.filter((u) => {
                                        const e = (u.email || "").trim().toLowerCase();
                                        return e && e !== currentEmail && !savedEmails.has(e);
                                    });
                                    return (
                                        <div className="kardex-panel-in mx-3 my-1.5 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                                            {switchError && (
                                                <p role="alert" className="text-[11px] font-medium text-[var(--danger)]">
                                                    {switchError}
                                                </p>
                                            )}
                                            {otherSaved.length > 0 && (
                                                <div className="space-y-1">
                                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                                        Saved on this browser
                                                    </p>
                                                    {otherSaved.map((acct) => {
                                                        const acctEmail = acct.user.email;
                                                        const isBusy = switchingEmail === acctEmail;
                                                        return (
                                                            <div key={acctEmail} className="flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    disabled={Boolean(switchingEmail)}
                                                                    onClick={() => handleSwitchSaved(acctEmail)}
                                                                    className={`flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left transition-colors hover:bg-[var(--social-bg)] disabled:opacity-60 ${focusRing}`}
                                                                >
                                                                    {/* SPRINT 4 - Display the account-specific profile picture. */}
                                                                    <UserAvatar
                                                                        name={acct.user.name || acctEmail}
                                                                        picture={recentUsers.find((user) => user.email?.trim().toLowerCase() === acctEmail.trim().toLowerCase())?.picture ?? acct.user.picture}
                                                                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[10px] font-bold text-[var(--accent)]"
                                                                    />
                                                                    <span className="min-w-0 flex-1">
                                                                        <span className="block truncate text-xs font-medium text-[var(--text-h)]">
                                                                            {isBusy ? "Switching…" : acct.user.name}
                                                                        </span>
                                                                        <span className="block truncate text-[10px] text-[var(--text)]">
                                                                            {acctEmail}
                                                                        </span>
                                                                    </span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeSavedAccount(acctEmail)}
                                                                    aria-label={`Remove ${acct.user.name} from saved accounts`}
                                                                    title="Remove saved session"
                                                                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                                                                >
                                                                    ×
                                                                </button>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                            {otherRecent.length > 0 && (
                                                <div className="space-y-1 border-t border-[var(--border)] pt-1.5">
                                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                                        Recent on this browser
                                                    </p>
                                                    {otherRecent.map((u) => (
                                                        <div key={u.email} className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    navigateFromMenu(`#login?email=${encodeURIComponent(u.email)}`)
                                                                }
                                                                className={`flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left transition-colors hover:bg-[var(--social-bg)] ${focusRing}`}
                                                            >
                                                                {/* SPRINT 4 - Display the account-specific profile picture. */}
                                                                <UserAvatar
                                                                    name={u.name || u.email}
                                                                    picture={u.picture}
                                                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--code-bg)] text-[10px] font-semibold text-[var(--text-h)]"
                                                                />
                                                                <span className="min-w-0 flex-1">
                                                                    <span className="block truncate text-xs font-medium text-[var(--text-h)]">
                                                                        {u.name}
                                                                    </span>
                                                                    <span className="block truncate text-[10px] text-[var(--text)]">
                                                                        Sign in as {u.email}
                                                                    </span>
                                                                </span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => removeRecentLogin(u.email)}
                                                                aria-label={`Remove ${u.name} from recent logins on this browser`}
                                                                title="Remove from this browser"
                                                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                                                            >
                                                                ×
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => navigateFromMenu("#login")}
                                                className={`flex min-h-8 w-full items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] ${focusRing}`}
                                            >
                                                Sign in with another account
                                            </button>
                                        </div>
                                    );
                                })()}

                                <button
                                    type="button"
                                    aria-haspopup="dialog"
                                    onClick={() => {
                                        setProfileOpen(false);
                                        setActivePanel(null);
                                        openShortcutsModal();
                                    }}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <rect x="2" y="5" width="20" height="14" rx="2" />
                                        <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M9 13h6" />
                                    </svg>
                                    <span>Keyboard shortcuts</span>
                                    {prefs.allowShortcuts && (
                                        <kbd
                                            aria-hidden="true"
                                            className="ml-auto rounded border border-[var(--border-strong)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text)]"
                                        >
                                            ?
                                        </kbd>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => navigateFromMenu("#preferences")}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <path d="M4 8h9" />
                                        <path d="M17 8h3" />
                                        <circle cx="15" cy="8" r="2" />
                                        <path d="M4 16h3" />
                                        <path d="M11 16h9" />
                                        <circle cx="9" cy="16" r="2" />
                                    </svg>
                                    <span>Preferences</span>
                                </button>
                            </div>

                            {/* Bottom Sign Out */}
                            <div className="py-1.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setProfileOpen(false);
                                        setActivePanel(null);
                                        setLogoutConfirmOpen(true);
                                    }}
                                    className={menuItemClass}
                                >
                                    <svg
                                        width={18}
                                        height={18}
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.7}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        className="shrink-0 text-[var(--text)]"
                                    >
                                        <path d="M12 2v9" />
                                        <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                                    </svg>
                                    <span>Sign out</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Full-width workspace search row for < lg, revealed by the header
                search toggle; basis-full forces it onto its own wrapped line of
                the sticky header and lg:hidden drops it once the inline input
                returns. The results panel inside SearchField spans this row. */}
            {mobileSearchOpen && (
                <div id="mobile-search-row" className="w-full basis-full pt-1 lg:hidden">
                    <SearchField
                        inputId="mobile-search-input"
                        query={query}
                        setQuery={setQuery}
                        open={open}
                        setOpen={setOpen}
                        matches={matches}
                        trimmedQuery={trimmedQuery}
                        allowShortcuts={prefs.allowShortcuts}
                        onSubmit={handleSearchSubmit}
                        onNavigate={navigateToSearchItem}
                        inputRef={mobileInputRef}
                        wrapRef={mobileSearchWrapRef}
                    />
                </div>
            )}
        </header>
        {logoutConfirmOpen && (
            <LogoutConfirmDialog
                user={profile}
                onConfirm={async () => {
                    await logout();
                    setLogoutConfirmOpen(false);
                    window.location.hash = "#login";
                }}
                onClose={() => setLogoutConfirmOpen(false)}
            />
        )}
        </>
    );
}

export default Header;