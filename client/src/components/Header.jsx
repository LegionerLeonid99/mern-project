import { useCallback, useEffect, useRef, useState } from "react";
import { authHeaders, clearSession, getSession } from "../api/auth";
import { isMac, shortcutAria, shortcutLabel } from "../utils/platform";
import { usePreferences, useUserProfile } from "../utils/preferences";
import { recordProjectVisit } from "../utils/recentProjects";

const API_BASE = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5001"
).replace(/\/$/, "");

// Context header for the content column (right of the sidebar).
// Not a primary navigation bar: primary navigation lives in Menu.jsx. This bar
// shows where the user is, what the page is for, a workspace search box (⌘K / Ctrl+K),
// today's date (task scheduling context), and the user profile account menu.

const pageMeta = {
    home: { crumb: "Home", blurb: "Workspace overview." },
    login: { crumb: "Login", blurb: "Sign in to KARDEX." },
    projects: { crumb: "Projects", blurb: "All projects in this workspace." },
    archived: { crumb: "Archived", blurb: "Archived projects you can restore anytime." },
    prompts: { crumb: "Prompt Library", blurb: "Prompts and AI context saved on this project's tasks." },
    taskarchive: { crumb: "Task Archive", blurb: "Finished tasks hidden from this project's board." },
    allprompts: { crumb: "Prompt Library", blurb: "Prompts saved on the tasks of all your projects." },
    kanban: { crumb: "Kanban Board", blurb: "Organise tasks across workflow stages." },
    members: { crumb: "Members", blurb: "Manage project members and their roles." },
    memberprofile: { crumb: "Member Profile", blurb: "View member details and assigned tasks." },
    invitations: { crumb: "Invitations", blurb: "Projects that have invited you to collaborate." },
    activity: { crumb: "Activity", blurb: "Everything that's happened across your projects." },
    tasksitems: { crumb: "Tasks Items", blurb: "Tasks currently on the board." },
    tasksdone: { crumb: "Tasks Done", blurb: "Completed task history." },
    tasksdue: { crumb: "Tasks Due", blurb: "Scheduled task dates." },
    preferences: { crumb: "Preferences", blurb: "Accessibility, shortcuts, and Kanban board display." },
};

const baseSearchableItems = [
    { id: "home", label: "Home", href: "#home", category: "Page", blurb: "Workspace overview" },
    { id: "projects", label: "Projects", href: "#projects", category: "Page", blurb: "All projects in this workspace" },
    { id: "archived", label: "Archived Projects", href: "#archived", category: "Page", blurb: "View and restore archived projects" },
    { id: "prompts", label: "Prompt Library", href: "#prompts", category: "Page", blurb: "Prompts saved on this project's tasks" },
    { id: "taskarchive", label: "Task Archive", href: "#taskarchive", category: "Page", blurb: "Archived tasks of this project" },
    { id: "allprompts", label: "Prompt Library (all projects)", href: "#allprompts", category: "Page", blurb: "Prompts from all your projects" },
    { id: "kanban", label: "Kanban Board", href: "#kanban", category: "Board", blurb: "Drag tasks across To Do, In Progress, Review, Done" },
    { id: "members", label: "Members", href: "#members", category: "Team", blurb: "Manage project members and roles" },
    { id: "invitations", label: "Invitations", href: "#invitations", category: "Page", blurb: "Projects that have invited you to collaborate" },
    { id: "activity", label: "Activity", href: "#activity", category: "Page", blurb: "Everything that's happened across your projects" },
    { id: "tasksitems", label: "Tasks Items", href: "#tasksitems", category: "Board", blurb: "Tasks currently on the board" },
    { id: "tasksdone", label: "Tasks Done", href: "#tasksdone", category: "Board", blurb: "Completed task history" },
    { id: "tasksdue", label: "Tasks Due", href: "#tasksdue", category: "Calendar", blurb: "Scheduled task dates" },
    { id: "preferences", label: "Preferences", href: "#preferences", category: "Settings", blurb: "Contrast themes, keyboard shortcuts, layout width" },
];

const fallbackSearchProjects = [
    { id: "project-a", label: "Project A", href: "#kanban", projectName: "Project A", category: "Project", blurb: "Kanban board & tasks for Project A" },
    { id: "project-b", label: "Project B", href: "#kanban", projectName: "Project B", category: "Project", blurb: "Kanban board & tasks for Project B" },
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

function Header({ page, currentUserRole }) {
    const [prefs] = usePreferences();
    const [profile, updateProfile] = useUserProfile();

    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [dbProjects, setDbProjects] = useState([]);
    const [isMemberProfile, setIsMemberProfile] = useState(false);
    const [loadedProjectRole, setLoadedProjectRole] = useState("");

    const loadSearchProjects = useCallback(async (signal) => {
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
        const controller = new AbortController();
        queueMicrotask(() => {
            if (!controller.signal.aborted) loadSearchProjects(controller.signal);
        });
        const onRefresh = () => loadSearchProjects();
        window.addEventListener("projectschange", onRefresh);
        return () => {
            controller.abort();
            window.removeEventListener("projectschange", onRefresh);
        };
    }, [loadSearchProjects]);

    const [profileOpen, setProfileOpen] = useState(false);
    const [activePanel, setActivePanel] = useState(null); // null | "status" | "edit"
    const [statusDraftEmoji, setStatusDraftEmoji] = useState(profile.statusEmoji || "");
    const [statusDraftText, setStatusDraftText] = useState(profile.statusText || "");
    const [nameDraft, setNameDraft] = useState(profile.name);
    const [handleDraft, setHandleDraft] = useState(profile.handle);

    const inputRef = useRef(null);
    const searchWrapRef = useRef(null);
    const profileWrapRef = useRef(null);
    const profileBtnRef = useRef(null);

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

            const projectId = localStorage.getItem("activeProjectId");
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

                const actorEmail = (getSession()?.user?.email || "demo@example.com").toLowerCase();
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
            : pageMeta[page] || pageMeta.home;

    useEffect(() => {
        const onKeyDown = (e) => {
            if (prefs.allowShortcuts) {
                const hasModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
                if (hasModifier && !e.altKey && e.key.toLowerCase() === "k") {
                    e.preventDefault();
                    inputRef.current?.focus();
                    setOpen(true);
                    setProfileOpen(false);
                    return;
                }
            }
            if (e.key === "Escape") {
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
                !searchWrapRef.current.contains(e.target)
            ) {
                setOpen(false);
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
    }, [prefs.allowShortcuts, profileOpen]);

    const searchableItems = [
        ...baseSearchableItems,
        ...(dbProjects.length > 0 ? dbProjects : fallbackSearchProjects),
    ];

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
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();

        if (matches.length > 0) {
            navigateToSearchItem(matches[0]);
        }
    };

    const toggleProfileMenu = () => {
        setProfileOpen((prev) => {
            const next = !prev;
            if (next) {
                setStatusDraftEmoji(profile.statusEmoji || "");
                setStatusDraftText(profile.statusText || "");
                setNameDraft(profile.name);
                setHandleDraft(profile.handle);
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

    const handleSaveProfile = (e) => {
        e.preventDefault();
        updateProfile({
            name: nameDraft,
            handle: handleDraft,
        });
        setActivePanel(null);
    };

    const navigateFromMenu = (hash) => {
        setProfileOpen(false);
        setActivePanel(null);
        window.location.hash = hash;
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
        <header className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--border)] bg-[var(--bg)] px-6 py-2.5 md:px-8">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-left">
                <nav aria-label="Breadcrumb">
                    <span
                        aria-current="page"
                        className="truncate text-sm font-semibold text-[var(--text-h)]"
                    >
                        {meta.crumb}
                    </span>
                </nav>

                <span
                    aria-hidden="true"
                    className="hidden h-4 w-px bg-[var(--border)] sm:block"
                />

                <p className="hidden text-[13px] text-[var(--text)] sm:block">
                    {meta.blurb}
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
                <div ref={searchWrapRef} className="relative">
                    <form
                        role="search"
                        aria-label="Workspace search"
                        onSubmit={handleSearchSubmit}
                        className="relative"
                    >
                        <label
                            htmlFor="header-search-input"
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
                            id="header-search-input"
                            ref={inputRef}
                            type="search"
                            aria-keyshortcuts={prefs.allowShortcuts ? shortcutAria : undefined}
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setOpen(true);
                            }}
                            onFocus={() => setOpen(true)}
                            placeholder="Search tasks, projects…"
                            className={`min-h-9 w-48 rounded-sm border border-[var(--border-strong)] bg-[var(--code-bg)] pl-8 text-[13px] text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:bg-[var(--bg)] [&::-webkit-search-cancel-button]:hidden sm:w-64 md:w-72 ${query || prefs.allowShortcuts ? "pr-14" : "pr-3"
                                } ${focusRing}`}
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
                            prefs.allowShortcuts && (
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
                            className="absolute top-full right-0 left-0 z-20 mt-1.5 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--code-bg)] shadow-[var(--shadow)]"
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
                                                    navigateToSearchItem(item);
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

                <div className="flex shrink-0 items-baseline gap-2">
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

                {/* User Profile Picture Icon & Account Dropdown */}
                <div ref={profileWrapRef} className="relative">
                    <button
                        ref={profileBtnRef}
                        type="button"
                        onClick={toggleProfileMenu}
                        aria-label="User account menu"
                        aria-haspopup="menu"
                        aria-expanded={profileOpen}
                        title={`${profile.name} (@${profile.handle})`}
                        className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--accent-bg)] text-[var(--accent)] transition-colors hover:border-[var(--accent)] ${focusRing}`}
                    >
                        <svg
                            width={22}
                            height={22}
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                            className="h-7 w-7 rounded-full"
                        >
                            <circle cx="12" cy="12" r="11" fill="var(--accent-bg)" />
                            <circle cx="12" cy="9" r="3.6" fill="var(--accent)" />
                            <path
                                d="M5.5 19.2c1.4-3 4-4.5 6.5-4.5s5.1 1.5 6.5 4.5"
                                stroke="var(--accent)"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                            />
                        </svg>
                        {(profile.statusEmoji || profile.statusText) && (
                            <span
                                aria-hidden="true"
                                className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[10px] leading-none"
                            >
                                {profile.statusEmoji || "•"}
                            </span>
                        )}
                    </button>

                    {profileOpen && (
                        <div
                            role="menu"
                            aria-label="Account options"
                            className="absolute top-full right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--code-bg)] text-left shadow-[var(--shadow)]"
                        >
                            {/* Top Identity Block */}
                            <div className="border-b border-[var(--border)] px-4 py-3.5">
                                <p className="truncate text-[15px] font-bold leading-snug text-[var(--text-h)]">
                                    {profile.name}
                                </p>
                                <p className="truncate text-sm text-[var(--text)]">@{profile.handle}</p>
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
                                    role="menuitem"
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
                                        className="mx-3 my-1.5 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"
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

                                <button
                                    type="button"
                                    role="menuitem"
                                    aria-expanded={activePanel === "edit"}
                                    onClick={() => setActivePanel((p) => (p === "edit" ? null : "edit"))}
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

                                {activePanel === "edit" && (
                                    <form
                                        onSubmit={handleSaveProfile}
                                        className="mx-3 my-1.5 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"
                                    >
                                        <div>
                                            <label
                                                htmlFor="header-profile-name"
                                                className="mb-1 block text-[11px] font-medium text-[var(--text)]"
                                            >
                                                Display name
                                            </label>
                                            <input
                                                id="header-profile-name"
                                                type="text"
                                                value={nameDraft}
                                                onChange={(e) => setNameDraft(e.target.value)}
                                                maxLength={60}
                                                className={`min-h-8 w-full rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 text-xs text-[var(--text-h)] ${focusRing}`}
                                            />
                                        </div>
                                        <div>
                                            <label
                                                htmlFor="header-profile-handle"
                                                className="mb-1 block text-[11px] font-medium text-[var(--text)]"
                                            >
                                                Handle
                                            </label>
                                            <input
                                                id="header-profile-handle"
                                                type="text"
                                                value={handleDraft}
                                                onChange={(e) => setHandleDraft(e.target.value)}
                                                maxLength={40}
                                                className={`min-h-8 w-full rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 text-xs text-[var(--text-h)] ${focusRing}`}
                                            />
                                        </div>
                                        <div className="flex items-center justify-between gap-2 pt-1">
                                            <a
                                                href="#members"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    navigateFromMenu("#members");
                                                }}
                                                className={`text-[11px] font-medium text-[var(--accent)] hover:underline ${focusRing}`}
                                            >
                                                View team members →
                                            </a>
                                            <button
                                                type="submit"
                                                className={`min-h-7 rounded bg-[var(--accent)] px-2.5 text-xs font-semibold text-[var(--bg)] ${focusRing}`}
                                            >
                                                Save
                                            </button>
                                        </div>
                                    </form>
                                )}

                                <button
                                    type="button"
                                    role="menuitem"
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
                                    role="menuitem"
                                    onClick={() => {
                                        // End the real session too, not just the view.
                                        clearSession();
                                        navigateFromMenu("#login");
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
        </header>
    );
}

export default Header;