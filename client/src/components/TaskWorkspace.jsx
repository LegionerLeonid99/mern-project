import { useEffect, useId, useRef, useState } from "react";
import { authHeaders } from "../api/auth";
import { useUserProfile, usePreferences } from "../utils/preferences";
import { defaultAssigneeName, initialsFor, mergeAssignees, resolveAssignee } from "../utils/assignees";

// Shared GitLab Work Items workspace for TasksItems, TasksDone, and TasksDue.
// Visual structure follows the GitLab Work items header, status tabs, scoped filter
// token bar, sort controls, and empty state using MongoDB Atlas light/dark tokens
// and WCAG 2.2 Level AA semantics.

const iconProps = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
};

const API_BASE = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5001"
).replace(/\/$/, "");

const SEED_STORAGE_KEY = "cm6311_workspace_tasks_v1";

const DEFAULT_PROJECTS = ["Project A", "Project B", "Project Alpha", "Project Beta"];

const STAGE_LABELS = {
    todo: "To Do",
    "in-progress": "In Progress",
    review: "In Review",
    done: "Done",
};

const PRIORITIES = ["High", "Medium", "Low"];

const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1 };

// Static presets; Assignee presets are generated from real DB users in buildFilterPresets().
const BASE_FILTER_PRESETS = [
    {
        id: "preset-high",
        label: "Priority = High",
        tokens: [{ id: "priority-high", key: "Priority", op: "=", value: "High", initials: null }],
    },
    {
        id: "preset-due-week",
        label: "Due = Due this week",
        tokens: [{ id: "due-week", key: "Due", op: "=", value: "Due this week", initials: null }],
    },
    {
        id: "preset-overdue",
        label: "Due = Overdue",
        tokens: [{ id: "due-overdue", key: "Due", op: "=", value: "Overdue", initials: null }],
    },
];

// Stable slug for assignee filter ids (emails contain @/. which break DOM ids).
function assigneeSlug(a) {
    return String(a.email || a.name).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

// One "Assignee = <name>" preset per real DB user, then the static presets.
function buildFilterPresets(assignees) {
    return [
        ...assignees.map((a) => ({
            id: `preset-assignee-${assigneeSlug(a)}`,
            label: `Assignee = ${a.name}`,
            tokens: [{ id: `assignee-${assigneeSlug(a)}`, key: "Assignee", op: "=", value: a.name, initials: a.initials, email: a.email || null }],
        })),
        ...BASE_FILTER_PRESETS,
    ];
}

function buildFilterOptions(assignees, projectNames) {
    return [
        ...assignees.map((a) => ({
            id: `assignee-${assigneeSlug(a)}`,
            group: "Assignee",
            key: "Assignee",
            op: "=",
            value: a.name,
            initials: a.initials,
            email: a.email || null,
        })),
        ...projectNames.map((p) => ({
            id: `project-${p.toLowerCase().replace(/\s+/g, "-")}`,
            group: "Project",
            key: "Project",
            op: "=",
            value: p,
            initials: null,
        })),
        ...PRIORITIES.map((p) => ({
            id: `priority-${p.toLowerCase()}`,
            group: "Priority",
            key: "Priority",
            op: "=",
            value: p,
            initials: null,
        })),
        { id: "due-week", group: "Due", key: "Due", op: "=", value: "Due this week", initials: null },
        { id: "due-overdue", group: "Due", key: "Due", op: "=", value: "Overdue", initials: null },
        { id: "due-upcoming", group: "Due", key: "Due", op: "=", value: "Due & overdue", initials: null },
    ];
}

function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function offsetIsoDate(days) {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, "0");
    const d = String(target.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatShortDate(isoDate) {
    if (!isoDate) return "No due date";
    const [year, month, day] = isoDate.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function classifyDueStatus(dueDate, status, todayIso, weekEndIso) {
    if (status === "closed") return "completed";
    if (!dueDate) return "none";
    if (dueDate < todayIso) return "overdue";
    if (dueDate === todayIso) return "due-today";
    if (dueDate <= weekEndIso) return "due-week";
    return "upcoming";
}

function buildInitialTasks() {
    const closedItemsDaniil = [
        ["G10-100", "Configure Express 5 CORS and /ping health endpoint", "Project A", "High", -3, -2],
        ["G10-099", "Build collapsible Menu sidebar with theme persistence", "Project A", "High", -4, -3],
        ["G10-098", "Implement Header breadcrumb and Ctrl+K search popover", "Project A", "Medium", -5, -4],
        ["G10-097", "Add bare-chrome #login route and split welcome layout", "Project B", "Medium", -6, -5],
        ["G10-096", "Verify WCAG 2.2 AA contrast tokens for dark mode", "Project A", "High", -7, -6],
        ["G10-095", "Create minimal Footer utility bar with back-to-top", "Project B", "Low", -8, -7],
        ["G10-094", "Scaffold Mongoose 9 connection check in server/index.js", "Project Alpha", "High", -9, -8],
        ["G10-093", "Set up Tailwind v4 CSS @import and Vite plugin", "Project Alpha", "Medium", -10, -9],
        ["G10-092", "Add ESLint react-hooks and react-refresh flat config", "Project Beta", "Low", -11, -10],
        ["G10-091", "Write dev.sh launcher script for concurrent dev servers", "Project Beta", "Medium", -12, -11],
        ["G10-090", "Document API route stubs in GET /pages directory", "Project A", "Low", -13, -12],
        ["G10-089", "Audit keyboard focus-visible rings on sidebar buttons", "Project B", "High", -14, -13],
        ["G10-088", "Standardise tabular-nums alignment for date counters", "Project Beta", "Low", -15, -14],
        ["G10-087", "Update AGENTS.md repository file index entries", "Project Alpha", "Low", -16, -15],
    ].map(([key, title, project, priority, createdOffset, updatedOffset]) => ({
        id: key.toLowerCase(),
        key,
        title,
        project,
        status: "closed",
        priority,
        assignee: "Daniil Osadcenco",
        assigneeInitials: "DO",
        dueDate: offsetIsoDate(updatedOffset),
        dueNote: null,
        createdAt: offsetIsoDate(createdOffset),
        updatedAt: offsetIsoDate(updatedOffset),
        stage: "Done",
    }));

    return [
        // 4 open tasks for Daniil Osadcenco across 3 active projects (Project Alpha, Project A, Project B):
        // 1 overdue (Project Alpha), 2 due this week (1 today by 3:00 PM), 1 upcoming.
        {
            id: "g10-104",
            key: "G10-104",
            title: "Fix Kanban column keyboard move fallback",
            project: "Project Alpha",
            status: "open",
            priority: "High",
            assignee: "Daniil Osadcenco",
            assigneeInitials: "DO",
            dueDate: offsetIsoDate(-2),
            dueNote: null,
            createdAt: offsetIsoDate(-10),
            updatedAt: offsetIsoDate(-1),
            stage: "In Progress",
        },
        {
            id: "g10-103",
            key: "G10-103",
            title: "Wire Work items filter token bar to Express endpoint",
            project: "Project A",
            status: "open",
            priority: "High",
            assignee: "Daniil Osadcenco",
            assigneeInitials: "DO",
            dueDate: offsetIsoDate(0),
            dueNote: "by 3:00 PM",
            createdAt: offsetIsoDate(-9),
            updatedAt: offsetIsoDate(0),
            stage: "In Review",
        },
        {
            id: "g10-102",
            key: "G10-102",
            title: "Add accessible status lozenges to Tasks Due view",
            project: "Project B",
            status: "open",
            priority: "Medium",
            assignee: "Daniil Osadcenco",
            assigneeInitials: "DO",
            dueDate: offsetIsoDate(3),
            dueNote: null,
            createdAt: offsetIsoDate(-3),
            updatedAt: offsetIsoDate(-1),
            stage: "To Do",
        },
        {
            id: "g10-101",
            key: "G10-101",
            title: "Document MongoDB Atlas colour tokens in style guide",
            project: "Project A",
            status: "open",
            priority: "Low",
            assignee: "Daniil Osadcenco",
            assigneeInitials: "DO",
            dueDate: offsetIsoDate(10),
            dueNote: null,
            createdAt: offsetIsoDate(-2),
            updatedAt: offsetIsoDate(-2),
            stage: "To Do",
        },
        // Teammate tasks across Project B and Project Beta (4th active project)
        {
            id: "g10-107",
            key: "G10-107",
            title: "Design Project Beta milestone timeline cards",
            project: "Project Beta",
            status: "open",
            priority: "Medium",
            assignee: "Dylan Pritchard",
            assigneeInitials: "DP",
            dueDate: offsetIsoDate(4),
            dueNote: null,
            createdAt: offsetIsoDate(-2),
            updatedAt: offsetIsoDate(-1),
            stage: "In Progress",
        },
        {
            id: "g10-106",
            key: "G10-106",
            title: "Review board stage transition validation rules",
            project: "Project B",
            status: "open",
            priority: "High",
            assignee: "Rhys Meredith",
            assigneeInitials: "RM",
            dueDate: offsetIsoDate(2),
            dueNote: null,
            createdAt: offsetIsoDate(-4),
            updatedAt: offsetIsoDate(-1),
            stage: "In Review",
        },
        {
            id: "g10-105",
            key: "G10-105",
            title: "Prepare sprint retrospective checklist template",
            project: "Project Beta",
            status: "open",
            priority: "Low",
            assignee: "Rhys Meredith",
            assigneeInitials: "RM",
            dueDate: offsetIsoDate(9),
            dueNote: null,
            createdAt: offsetIsoDate(-5),
            updatedAt: offsetIsoDate(-2),
            stage: "To Do",
        },
        ...closedItemsDaniil,
        {
            id: "g10-086",
            key: "G10-086",
            title: "Refine Kanban board empty-state typography scale",
            project: "Project A",
            status: "closed",
            priority: "Medium",
            assignee: "Carys Bowen",
            assigneeInitials: "CB",
            dueDate: offsetIsoDate(-4),
            dueNote: null,
            createdAt: offsetIsoDate(-8),
            updatedAt: offsetIsoDate(-4),
            stage: "Done",
        },
        {
            id: "g10-085",
            key: "G10-085",
            title: "Test screen-reader announcements for toast alerts",
            project: "Project B",
            status: "closed",
            priority: "High",
            assignee: "Carys Bowen",
            assigneeInitials: "CB",
            dueDate: offsetIsoDate(-6),
            dueNote: null,
            createdAt: offsetIsoDate(-10),
            updatedAt: offsetIsoDate(-6),
            stage: "Done",
        },
        {
            id: "g10-084",
            key: "G10-084",
            title: "Align mobile sidebar focus trap with WCAG 2.2",
            project: "Project Alpha",
            status: "closed",
            priority: "High",
            assignee: "Rhys Meredith",
            assigneeInitials: "RM",
            dueDate: offsetIsoDate(-7),
            dueNote: null,
            createdAt: offsetIsoDate(-12),
            updatedAt: offsetIsoDate(-7),
            stage: "Done",
        },
        {
            id: "g10-083",
            key: "G10-083",
            title: "Seed sample Kanban board schema for Project Beta",
            project: "Project Beta",
            status: "closed",
            priority: "Medium",
            assignee: "Dylan Pritchard",
            assigneeInitials: "DP",
            dueDate: offsetIsoDate(-9),
            dueNote: null,
            createdAt: offsetIsoDate(-14),
            updatedAt: offsetIsoDate(-9),
            stage: "Done",
        },
    ];
}

function matchesToken(task, token, todayIso, weekEndIso) {
    if (token.key === "Assignee") {
        // DB users are stored by email; match email first, else fall back to display name.
        if (token.email) return task.assigneeEmail ? task.assigneeEmail === token.email : task.assignee === token.value;
        return task.assignee === token.value;
    }
    if (token.key === "Project") return task.project === token.value;
    if (token.key === "Priority") return task.priority === token.value;
    if (token.key === "Due") {
        const dueStatus = classifyDueStatus(task.dueDate, task.status, todayIso, weekEndIso);
        if (token.value === "Overdue") return dueStatus === "overdue";
        if (token.value === "Due this week") return dueStatus === "due-today" || dueStatus === "due-week";
        if (token.value === "Due & overdue") {
            return dueStatus === "overdue" || dueStatus === "due-today" || dueStatus === "due-week";
        }
    }
    return true;
}

function sortTasks(list, sortBy, sortDir) {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
        let cmp = 0;
        if (sortBy === "created") {
            cmp = a.createdAt.localeCompare(b.createdAt);
        } else if (sortBy === "updated") {
            cmp = a.updatedAt.localeCompare(b.updatedAt);
        } else if (sortBy === "due") {
            const da = a.dueDate || "9999-12-31";
            const db = b.dueDate || "9999-12-31";
            cmp = da.localeCompare(db);
        } else if (sortBy === "priority") {
            cmp = (PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0);
        } else if (sortBy === "title") {
            cmp = a.title.localeCompare(b.title);
        }
        if (cmp === 0) cmp = a.key.localeCompare(b.key);
        return cmp * dir;
    });
}

function PriorityBadge({ priority }) {
    const toneClass =
        priority === "High"
            ? "border-[light-dark(#fecaca,rgba(248,113,113,0.35))] bg-[light-dark(#fef2f2,rgba(248,113,113,0.14))] text-[light-dark(#b91c1c,#f87171)]"
            : priority === "Medium"
              ? "border-[light-dark(#bfdbfe,rgba(96,165,250,0.35))] bg-[light-dark(#eff6ff,rgba(96,165,250,0.14))] text-[light-dark(#1d4ed8,#60a5fa)]"
              : "border-[var(--border)] bg-[var(--code-bg)] text-[var(--text)]";

    return (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneClass}`}>
            {priority === "High" ? (
                <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path d="m18 15-6-6-6 6" />
                </svg>
            ) : priority === "Medium" ? (
                <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path d="M5 12h14" />
                </svg>
            ) : (
                <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                </svg>
            )}
            {priority}
        </span>
    );
}

function DueBadge({ task, todayIso, weekEndIso }) {
    if (!task.dueDate) return null;
    const dueStatus = classifyDueStatus(task.dueDate, task.status, todayIso, weekEndIso);
    const shortDate = formatShortDate(task.dueDate);

    let label = `Due ${shortDate}`;
    let toneClass = "border-[var(--border)] bg-[var(--code-bg)] text-[var(--text)]";

    if (dueStatus === "overdue") {
        label = `Overdue · ${shortDate}`;
        toneClass =
            "border-[light-dark(#fecaca,rgba(248,113,113,0.35))] bg-[light-dark(#fef2f2,rgba(248,113,113,0.14))] text-[light-dark(#b91c1c,#f87171)]";
    } else if (dueStatus === "due-today") {
        label = task.dueNote ? `Due today ${task.dueNote}` : "Due today";
        toneClass =
            "border-[light-dark(#bfdbfe,rgba(96,165,250,0.35))] bg-[light-dark(#eff6ff,rgba(96,165,250,0.14))] text-[light-dark(#1d4ed8,#60a5fa)]";
    } else if (dueStatus === "due-week") {
        label = `Due ${shortDate}`;
        toneClass = "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]";
    } else if (dueStatus === "completed") {
        label = `Closed ${shortDate}`;
    }

    return (
        <span className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium tabular-nums ${toneClass}`}>
            <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            {label}
        </span>
    );
}

function loadSeedTasks() {
    try {
        const raw = localStorage.getItem(SEED_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch {
        // ignore storage errors
    }
    const seeded = buildInitialTasks();
    try {
        localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify(seeded));
    } catch {
        // ignore storage errors
    }
    return seeded;
}

function saveSeedTasks(list) {
    try {
        localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify(list));
    } catch {
        // ignore storage errors
    }
    window.dispatchEvent(new Event("seedtaskschange"));
}

function mapDbTask(t, todayIso, assignees) {
    const id = String(t._id || t.id);
    const assigneeEmail = t.assigneeUserId || null;
    // Resolve saved assignee identifier (email, id, or name) against real DB users & members.
    const matched = resolveAssignee(assigneeEmail, assignees);
    const assignee = matched?.name || assigneeEmail || "Unassigned";
    const resolvedEmail = matched?.email || assigneeEmail;
    const status = t.status === "done" ? "closed" : "open";
    return {
        id,
        dbId: id,
        isDbTask: true,
        key: `DB-${id.slice(-4).toUpperCase()}`,
        title: t.title,
        project: t.projectName || "Workspace",
        projectId: t.projectId,
        status,
        priority: t.type === "bug" ? "High" : "Medium",
        assignee,
        assigneeEmail: resolvedEmail,
        assigneeInitials: matched?.initials || initialsFor(assignee),
        dueDate: t.dueDate || null,
        dueNote: null,
        createdAt: t.createdDate || (t.createdAt ? String(t.createdAt).slice(0, 10) : todayIso),
        updatedAt: t.updatedAt ? String(t.updatedAt).slice(0, 10) : t.createdDate || todayIso,
        stage: STAGE_LABELS[t.status] || "To Do",
    };
}

// Module-level snapshot loader keeps React Compiler happy (avoids useCallback memoization mismatches).
async function fetchWorkspaceSnapshot(signal) {
    const safeFetch = (path) =>
        fetch(`${API_BASE}${path}`, { headers: authHeaders(), signal }).catch((err) => {
            if (err.name === "AbortError") throw err;
            return null;
        });

    const [tasksRes, projectsRes, usersRes] = await Promise.all([
        safeFetch("/api/tasks"),
        safeFetch("/api/projects"),
        safeFetch("/api/users"),
    ]);

    let connected = false;
    let fetchedProjects = [];
    let fetchedUsers = [];
    let apiTasks = [];

    if (projectsRes?.ok) {
        connected = true;
        const projJson = await projectsRes.json().catch(() => null);
        if (projJson?.ok && Array.isArray(projJson.data)) {
            fetchedProjects = projJson.data;
        }
    }

    if (usersRes?.ok) {
        connected = true;
        const usersJson = await usersRes.json().catch(() => null);
        if (usersJson?.ok && Array.isArray(usersJson.data)) {
            fetchedUsers = usersJson.data;
        }
    }

    if (tasksRes?.ok) {
        connected = true;
        const taskJson = await tasksRes.json().catch(() => null);
        if (taskJson?.ok && taskJson.data) {
            apiTasks = Array.isArray(taskJson.data.tasks) ? taskJson.data.tasks : [];
            if (fetchedProjects.length === 0 && Array.isArray(taskJson.data.projects)) {
                fetchedProjects = taskJson.data.projects;
            }
            if (fetchedUsers.length === 0 && Array.isArray(taskJson.data.users)) {
                fetchedUsers = taskJson.data.users;
            }
        }
    }

    return { connected, fetchedProjects, fetchedUsers, apiTasks };
}

function TaskWorkspace({
    defaultTab = "open",
    defaultSort = "created",
    defaultSortDir = "desc",
    defaultTokens = [],
    pageTitle = "Work items",
    pageCrumb = "Work items",
    pageSubtitle = "",
    endpoint = "GET /TasksItems",
}) {
    const [prefs] = usePreferences();
    const [profile] = useUserProfile();
    const todayIso = getTodayIso();
    const weekEndIso = offsetIsoDate(7);

    const [seedTasks, setSeedTasks] = useState(loadSeedTasks);
    const [dbTasks, setDbTasks] = useState([]);
    const [dbProjects, setDbProjects] = useState([]);
    const [dbUsers, setDbUsers] = useState([]);
    const [apiConnected, setApiConnected] = useState(false);

    // Wire real DB users + project members; fall back only to the active signed-in user before fetch.
    const mergedAssignees = mergeAssignees(dbUsers, dbProjects);
    const assignees =
        mergedAssignees.length > 0
            ? mergedAssignees
            : profile?.email && profile.name !== "Guest"
              ? [
                    {
                        id: profile.email,
                        name: profile.name,
                        email: profile.email,
                        initials: initialsFor(profile.name),
                    },
                ]
              : [];

    const [activeTab, setActiveTab] = useState(defaultTab);
    const [tokens, setTokens] = useState(defaultTokens);
    const [searchQuery, setSearchQuery] = useState("");
    const [sortBy, setSortBy] = useState(defaultSort);
    const [sortDir, setSortDir] = useState(defaultSortDir);
    const [expandedTaskId, setExpandedTaskId] = useState(null);
    const [statusMessage, setStatusMessage] = useState(`Connected view ready · matching Express route ${endpoint}`);

    // Popover & inline creation state
    const [createMenuOpen, setCreateMenuOpen] = useState(false);
    const [createFormOpen, setCreateFormOpen] = useState(false);
    const [selectedCreateProject, setSelectedCreateProject] = useState("");
    const [newTitle, setNewTitle] = useState("");
    const [newPriority, setNewPriority] = useState("Medium");
    const [newAssignee, setNewAssignee] = useState("");
    const [newDueDate, setNewDueDate] = useState(todayIso);
    const [titleError, setTitleError] = useState("");

    const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
    const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
    const [addFilterOpen, setAddFilterOpen] = useState(false);

    const createWrapRef = useRef(null);
    const actionsWrapRef = useRef(null);
    const historyWrapRef = useRef(null);
    const addFilterWrapRef = useRef(null);
    const newTitleInputRef = useRef(null);

    const sessionEmail = profile?.email || null;
    const effectiveAssignee =
        newAssignee && assignees.some((a) => a.name === newAssignee)
            ? newAssignee
            : defaultAssigneeName(assignees, sessionEmail);

    const sortSelectId = useId();
    const searchInputId = useId();
    const newTitleId = useId();
    const newTitleErrorId = useId();
    const newProjectId = useId();
    const newPriorityId = useId();
    const newAssigneeId = useId();
    const newDueId = useId();
    const tabListBaseId = useId();

    const applySnapshot = ({ connected, fetchedProjects, fetchedUsers, apiTasks }) => {
        if (!connected) return;
        setApiConnected(true);
        setDbProjects(fetchedProjects);
        setDbUsers(fetchedUsers);
        if (fetchedProjects.length > 0) {
            setSelectedCreateProject((curr) =>
                fetchedProjects.some((p) => p.name === curr) ? curr : fetchedProjects[0].name
            );
        }
        const currentTodayIso = getTodayIso();
        const freshAssignees = mergeAssignees(fetchedUsers, fetchedProjects);
        setDbTasks(apiTasks.map((t) => mapDbTask(t, currentTodayIso, freshAssignees)));
    };

    useEffect(() => {
        const controller = new AbortController();
        fetchWorkspaceSnapshot(controller.signal)
            .then((snapshot) => {
                if (!controller.signal.aborted) applySnapshot(snapshot);
            })
            .catch(() => {});
        return () => controller.abort();
    }, []);

    useEffect(() => {
        const onRefresh = () => {
            fetchWorkspaceSnapshot().then(applySnapshot).catch(() => {});
        };
        const onSeedSync = () => setSeedTasks(loadSeedTasks());
        const onStorage = (event) => {
            if (!event.key || event.key === SEED_STORAGE_KEY) {
                setSeedTasks(loadSeedTasks());
            }
        };
        window.addEventListener("taskschange", onRefresh);
        window.addEventListener("projectschange", onRefresh);
        window.addEventListener("sessionchange", onRefresh);
        window.addEventListener("seedtaskschange", onSeedSync);
        window.addEventListener("storage", onStorage);
        return () => {
            window.removeEventListener("taskschange", onRefresh);
            window.removeEventListener("projectschange", onRefresh);
            window.removeEventListener("sessionchange", onRefresh);
            window.removeEventListener("seedtaskschange", onSeedSync);
            window.removeEventListener("storage", onStorage);
        };
    }, []);

    const projectOptions = apiConnected
        ? Array.from(new Set(dbProjects.map((p) => p.name)))
        : Array.from(new Set([...dbProjects.map((p) => p.name), ...DEFAULT_PROJECTS]));
    const addFilterOptions = buildFilterOptions(assignees, projectOptions);
    // One "Assignee = <name>" preset per loaded DB user + static presets.
    const filterPresets = buildFilterPresets(assignees);
    const seenTaskIds = new Set(dbTasks.map((t) => t.id));
    const tasks = apiConnected ? dbTasks : [...dbTasks, ...seedTasks.filter((t) => !seenTaskIds.has(t.id))];

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setCreateMenuOpen(false);
                setActionsMenuOpen(false);
                setHistoryMenuOpen(false);
                setAddFilterOpen(false);
                setExpandedTaskId(null);
            }
        };

        const handleMouseDown = (e) => {
            if (createWrapRef.current && !createWrapRef.current.contains(e.target)) {
                setCreateMenuOpen(false);
            }
            if (actionsWrapRef.current && !actionsWrapRef.current.contains(e.target)) {
                setActionsMenuOpen(false);
            }
            if (historyWrapRef.current && !historyWrapRef.current.contains(e.target)) {
                setHistoryMenuOpen(false);
            }
            if (addFilterWrapRef.current && !addFilterWrapRef.current.contains(e.target)) {
                setAddFilterOpen(false);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        document.addEventListener("mousedown", handleMouseDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            document.removeEventListener("mousedown", handleMouseDown);
        };
    }, []);

    // Scoped filtering across all tasks
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const baseFilteredTasks = tasks.filter((task) => {
        for (const token of tokens) {
            if (!matchesToken(task, token, todayIso, weekEndIso)) return false;
        }
        if (normalizedQuery) {
            const haystack = `${task.key} ${task.title} ${task.project} ${task.assignee} ${task.priority} ${task.stage}`.toLowerCase();
            if (!haystack.includes(normalizedQuery)) return false;
        }
        return true;
    });

    const openCount = baseFilteredTasks.filter((t) => t.status === "open").length;
    const closedCount = baseFilteredTasks.filter((t) => t.status === "closed").length;
    const allCount = baseFilteredTasks.length;

    const tabFilteredTasks =
        activeTab === "all"
            ? baseFilteredTasks
            : baseFilteredTasks.filter((t) => t.status === activeTab);

    const visibleTasks = sortTasks(tabFilteredTasks, sortBy, sortDir);

    const upsertToken = (nextToken) => {
        setTokens((prev) => {
            const withoutSameKey = prev.filter((t) => t.key !== nextToken.key);
            return [...withoutSameKey, nextToken];
        });
    };

    const removeToken = (tokenId) => {
        setTokens((prev) => prev.filter((t) => t.id !== tokenId));
        setStatusMessage("Removed filter token.");
    };

    const clearAllFilters = () => {
        setTokens([]);
        setSearchQuery("");
        setStatusMessage("Cleared all search text and filter tokens.");
    };

    const applyPreset = (preset) => {
        setTokens(preset.tokens);
        setHistoryMenuOpen(false);
        setStatusMessage(`Applied preset filter: ${preset.label}.`);
    };

    const toggleTaskStatus = async (taskId) => {
        const target = tasks.find((t) => t.id === taskId);
        if (!target) return;
        const nextStatus = target.status === "open" ? "closed" : "open";
        const nextStage = nextStatus === "closed" ? "Done" : "To Do";

        if (target.isDbTask) {
            const nextKanbanStatus = nextStatus === "closed" ? "done" : "todo";
            setDbTasks((prev) =>
                prev.map((task) =>
                    task.id === taskId
                        ? { ...task, status: nextStatus, stage: nextStage, updatedAt: todayIso }
                        : task
                )
            );
            setStatusMessage(`${target.key} marked ${nextStatus}.`);
            try {
                const res = await fetch(`${API_BASE}/api/tasks/${encodeURIComponent(target.dbId)}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json", ...authHeaders() },
                    body: JSON.stringify({ status: nextKanbanStatus }),
                });
                const json = await res.json();
                if (!res.ok || !json.ok) {
                    throw new Error(json.error || "Could not update task status.");
                }
                window.dispatchEvent(new Event("taskschange"));
            } catch (err) {
                setDbTasks((prev) =>
                    prev.map((task) => (task.id === taskId ? target : task))
                );
                setStatusMessage(err.message || "Failed to update task status.");
            }
            return;
        }

        const nextSeed = seedTasks.map((task) => {
            if (task.id !== taskId) return task;
            return {
                ...task,
                status: nextStatus,
                stage: nextStatus === "closed" ? "Done" : "In Progress",
                updatedAt: todayIso,
            };
        });
        setSeedTasks(nextSeed);
        saveSeedTasks(nextSeed);
        setStatusMessage(`${target.key} marked ${nextStatus}.`);
    };

    const updateTaskPriority = (taskId, priority) => {
        const target = tasks.find((t) => t.id === taskId);
        if (!target) return;
        if (target.isDbTask) {
            setDbTasks((prev) =>
                prev.map((task) => (task.id === taskId ? { ...task, priority, updatedAt: todayIso } : task))
            );
            setStatusMessage(`Updated priority to ${priority}.`);
            return;
        }
        const nextSeed = seedTasks.map((task) =>
            task.id === taskId ? { ...task, priority, updatedAt: todayIso } : task
        );
        setSeedTasks(nextSeed);
        saveSeedTasks(nextSeed);
        setStatusMessage(`Updated priority to ${priority}.`);
    };

    const openCreateForProject = (projectName) => {
        setSelectedCreateProject(projectName);
        setCreateMenuOpen(false);
        setCreateFormOpen(true);
        setTitleError("");
        setTimeout(() => newTitleInputRef.current?.focus(), 0);
    };

    const handleCreateTask = async (e) => {
        e.preventDefault();
        const trimmedTitle = newTitle.trim();
        if (!trimmedTitle) {
            setTitleError("Please enter a work item title.");
            newTitleInputRef.current?.focus();
            return;
        }
        const assigneeObj = assignees.find((a) => a.name === effectiveAssignee) || null;
        const matchedProject = dbProjects.find((p) => p.name === selectedCreateProject);

        try {
            const res = await fetch(`${API_BASE}/api/tasks`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...authHeaders() },
                body: JSON.stringify({
                    title: trimmedTitle,
                    projectId: matchedProject?.id,
                    projectName: selectedCreateProject,
                    // Email keeps assigneeUserId in sync with /api/dashboard/my-tasks (queries by email).
                    assignee: assigneeObj ? assigneeObj.email || assigneeObj.name : null,
                    dueDate: newDueDate || todayIso,
                    status: "todo",
                    type: newPriority === "High" ? "bug" : "feature",
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.ok) throw new Error(json.error || "Could not create task.");
            const mapped = mapDbTask(json.data, todayIso, assignees);
            setDbTasks((prev) => [mapped, ...prev]);
            setNewTitle("");
            setTitleError("");
            setCreateFormOpen(false);
            setActiveTab("open");
            setStatusMessage(`Created #${mapped.key} in ${selectedCreateProject}.`);
            window.dispatchEvent(new Event("taskschange"));
            return;
        } catch {
            // Fall back to local persistence when backend is unavailable
        }

        const numericSuffix =
            seedTasks.reduce((max, item) => {
                const parsed = Number.parseInt(item.key.split("-")[1], 10);
                return Number.isNaN(parsed) ? max : Math.max(max, parsed);
            }, 107) + 1;
        const newKey = `G10-${numericSuffix}`;
        const fallbackAssignee = assigneeObj || { name: "Unassigned", initials: "UN" };
        const createdItem = {
            id: newKey.toLowerCase(),
            key: newKey,
            title: trimmedTitle,
            project: selectedCreateProject,
            status: "open",
            priority: newPriority,
            assignee: fallbackAssignee.name,
            assigneeInitials: fallbackAssignee.initials,
            dueDate: newDueDate || todayIso,
            dueNote: newDueDate === todayIso ? "by 5:00 PM" : null,
            createdAt: todayIso,
            updatedAt: todayIso,
            stage: "To Do",
        };
        const nextSeed = [createdItem, ...seedTasks];
        setSeedTasks(nextSeed);
        saveSeedTasks(nextSeed);
        setNewTitle("");
        setTitleError("");
        setCreateFormOpen(false);
        setActiveTab("open");
        setStatusMessage(`Created #${newKey} in ${selectedCreateProject}.`);
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const raw = searchQuery.trim();
        if (!raw) {
            setStatusMessage(`Showing ${visibleTasks.length} matching work items.`);
            return;
        }
        const colonIdx = raw.indexOf(":");
        if (colonIdx > 0) {
            const rawKey = raw.slice(0, colonIdx).trim().toLowerCase();
            const rawVal = raw.slice(colonIdx + 1).trim().toLowerCase();
            const matchedOption = addFilterOptions.find(
                (opt) => opt.key.toLowerCase() === rawKey && opt.value.toLowerCase().includes(rawVal)
            );
            if (matchedOption) {
                upsertToken(matchedOption);
                setSearchQuery("");
                setStatusMessage(`Added filter ${matchedOption.key} = ${matchedOption.value}.`);
                return;
            }
        }
        setStatusMessage(`Filtered by “${raw}” — ${visibleTasks.length} results.`);
    };

    const handleMarkVisibleClosed = async () => {
        const visibleOpen = visibleTasks.filter((t) => t.status === "open");
        if (visibleOpen.length === 0) {
            setActionsMenuOpen(false);
            setStatusMessage("No open items in current view to close.");
            return;
        }
        const dbOpen = visibleOpen.filter((t) => t.isDbTask);
        const seedIds = new Set(visibleOpen.filter((t) => !t.isDbTask).map((t) => t.id));

        if (seedIds.size > 0) {
            const nextSeed = seedTasks.map((task) =>
                seedIds.has(task.id) ? { ...task, status: "closed", stage: "Done", updatedAt: todayIso } : task
            );
            setSeedTasks(nextSeed);
            saveSeedTasks(nextSeed);
        }

        if (dbOpen.length > 0) {
            const dbIdSet = new Set(dbOpen.map((t) => t.id));
            setDbTasks((prev) =>
                prev.map((task) =>
                    dbIdSet.has(task.id) ? { ...task, status: "closed", stage: "Done", updatedAt: todayIso } : task
                )
            );
            await Promise.all(
                dbOpen.map((t) =>
                    fetch(`${API_BASE}/api/tasks/${encodeURIComponent(t.dbId)}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json", ...authHeaders() },
                        body: JSON.stringify({ status: "done" }),
                    }).catch(() => null)
                )
            );
            window.dispatchEvent(new Event("taskschange"));
        }

        setActionsMenuOpen(false);
        setStatusMessage(`Closed ${visibleOpen.length} visible open work item${visibleOpen.length > 1 ? "s" : ""}.`);
    };

    const handleResetDemo = () => {
        const reset = buildInitialTasks();
        setSeedTasks(reset);
        saveSeedTasks(reset);
        setTokens(defaultTokens);
        setSearchQuery("");
        setActiveTab(defaultTab);
        setSortBy(defaultSort);
        setSortDir(defaultSortDir);
        setActionsMenuOpen(false);
        fetchWorkspaceSnapshot().then(applySnapshot).catch(() => {});
        setStatusMessage("Reset demo work items to defaults.");
    };

    const tabs = [
        { id: "open", label: "Open", count: openCount },
        { id: "closed", label: "Closed", count: closedCount },
        { id: "all", label: "All", count: allCount },
    ];

    const handleTabKeyDown = (e, index) => {
        let nextIndex = null;
        if (e.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
        else if (e.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") nextIndex = 0;
        else if (e.key === "End") nextIndex = tabs.length - 1;
        if (nextIndex !== null) {
            e.preventDefault();
            const target = tabs[nextIndex];
            setActiveTab(target.id);
            document.getElementById(`${tabListBaseId}-tab-${target.id}`)?.focus();
        }
    };

    return (
        <section
            aria-labelledby="work-items-heading"
            className={`layout-container mx-auto w-full space-y-6 text-left ${
                prefs.layoutWidth === "fluid" ? "max-w-full" : "max-w-6xl"
            }`}
        >
            {/* GitLab Work Items Workspace */}
            <div className="space-y-3">
                {/* Breadcrumb trail */}
                <nav aria-label="Work items breadcrumb">
                    <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
                        <li>
                            <a
                                href="#home"
                                className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Your work
                            </a>
                        </li>
                        <li aria-hidden="true" className="text-[var(--text)]">
                            /
                        </li>
                        <li>
                            <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                                {pageCrumb}
                            </span>
                        </li>
                    </ol>
                </nav>

                {/* Page Title + GitLab Split Create Button */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1
                            id="work-items-heading"
                            className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]"
                        >
                            {pageTitle}
                        </h1>
                        {pageSubtitle && (
                            <p className="mt-1 text-xs text-[var(--text)]">{pageSubtitle}</p>
                        )}
                    </div>

                    <div ref={createWrapRef} className="relative">
                        <div className="inline-flex items-stretch overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--text-h)] text-[var(--bg)] shadow-2xs">
                            <button
                                type="button"
                                onClick={() => setCreateMenuOpen((o) => !o)}
                                className="min-h-9 px-3.5 text-[13px] font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Select project to create issue
                            </button>
                            <button
                                type="button"
                                onClick={() => setCreateMenuOpen((o) => !o)}
                                aria-label="Choose project for new work item"
                                aria-haspopup="menu"
                                aria-expanded={createMenuOpen}
                                className="flex min-h-9 w-9 items-center justify-center border-l border-[var(--border-strong)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                                    <path d="m6 9 6 6 6-6" />
                                </svg>
                            </button>
                        </div>

                        {createMenuOpen && (
                            <div
                                role="menu"
                                aria-label="Select project"
                                className="kardex-popover-in absolute right-0 z-20 mt-1.5 w-56 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-[var(--shadow)]"
                            >
                                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                    Create work item in
                                </p>
                                {projectOptions.map((project) => (
                                    <button
                                        key={project}
                                        type="button"
                                        role="menuitem"
                                        onClick={() => openCreateForProject(project)}
                                        className="flex min-h-9 w-full items-center justify-between px-3 py-1.5 text-left text-xs font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                    >
                                        <span>{project}</span>
                                        <span className="text-[11px] text-[var(--accent)]">+ New</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Inline Create Work Item Form */}
                {createFormOpen && (
                    <form
                        onSubmit={handleCreateTask}
                        aria-label="New work item"
                        className="kardex-panel-in rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-4 shadow-xs"
                    >
                        <div className="flex items-center justify-between gap-2 pb-3">
                            <h2 className="!m-0 !text-sm !font-semibold text-[var(--text-h)]">
                                New work item in {selectedCreateProject}
                            </h2>
                            <button
                                type="button"
                                onClick={() => setCreateFormOpen(false)}
                                aria-label="Close new work item form"
                                className="flex h-8 w-8 items-center justify-center rounded-sm text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                ×
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="sm:col-span-2">
                                <label htmlFor={newTitleId} className="mb-1 block text-xs font-medium text-[var(--text-h)]">
                                    Title
                                </label>
                                <input
                                    id={newTitleId}
                                    ref={newTitleInputRef}
                                    type="text"
                                    value={newTitle}
                                    onChange={(e) => {
                                        setNewTitle(e.target.value);
                                        if (titleError) setTitleError("");
                                    }}
                                    aria-invalid={titleError ? "true" : undefined}
                                    aria-describedby={titleError ? newTitleErrorId : undefined}
                                    placeholder="e.g. Add task drawer keyboard shortcuts"
                                    className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                />
                                {titleError && (
                                    <p id={newTitleErrorId} role="alert" className="mt-1 text-xs text-[light-dark(#b91c1c,#f87171)]">
                                        {titleError}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label htmlFor={newProjectId} className="mb-1 block text-xs font-medium text-[var(--text-h)]">
                                    Project
                                </label>
                                <select
                                    id={newProjectId}
                                    value={selectedCreateProject}
                                    onChange={(e) => setSelectedCreateProject(e.target.value)}
                                    className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    {projectOptions.map((project) => (
                                        <option key={project} value={project}>
                                            {project}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor={newAssigneeId} className="mb-1 block text-xs font-medium text-[var(--text-h)]">
                                    Assignee
                                </label>
                                <select
                                    id={newAssigneeId}
                                    value={effectiveAssignee}
                                    onChange={(e) => setNewAssignee(e.target.value)}
                                    className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    {assignees.length === 0 ? (
                                        <option value="">Unassigned</option>
                                    ) : (
                                        assignees.map((a) => (
                                            <option key={a.email || a.name} value={a.name}>
                                                {a.name}
                                            </option>
                                        ))
                                    )}
                                </select>
                            </div>

                            <div>
                                <label htmlFor={newPriorityId} className="mb-1 block text-xs font-medium text-[var(--text-h)]">
                                    Priority
                                </label>
                                <select
                                    id={newPriorityId}
                                    value={newPriority}
                                    onChange={(e) => setNewPriority(e.target.value)}
                                    className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    {PRIORITIES.map((priority) => (
                                        <option key={priority} value={priority}>
                                            {priority}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor={newDueId} className="mb-1 block text-xs font-medium text-[var(--text-h)]">
                                    Due date
                                </label>
                                <input
                                    id={newDueId}
                                    type="date"
                                    value={newDueDate}
                                    onChange={(e) => setNewDueDate(e.target.value)}
                                    className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                />
                            </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setCreateFormOpen(false)}
                                className="min-h-9 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="min-h-9 rounded-sm bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Create work item
                            </button>
                        </div>
                    </form>
                )}

                {/* Status Tabs + Overflow ⋮ Menu */}
                <div className="flex items-center justify-between gap-4 border-b border-[var(--border)]">
                    <div role="tablist" aria-label="Work item status" className="flex items-center gap-1">
                        {tabs.map((tab, index) => {
                            const selected = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    id={`${tabListBaseId}-tab-${tab.id}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    aria-controls={`${tabListBaseId}-panel`}
                                    tabIndex={selected ? 0 : -1}
                                    onClick={() => setActiveTab(tab.id)}
                                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                                    className={`-mb-px inline-flex min-h-10 items-center gap-2 border-b-2 px-3 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] ${
                                        selected
                                            ? "border-[var(--text-h)] font-semibold text-[var(--text-h)]"
                                            : "border-transparent font-medium text-[var(--text)] hover:text-[var(--text-h)]"
                                    }`}
                                >
                                    <span>{tab.label}</span>
                                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--social-bg)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-h)]">
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div ref={actionsWrapRef} className="relative pb-1">
                        <button
                            type="button"
                            onClick={() => setActionsMenuOpen((o) => !o)}
                            aria-label="Work item actions"
                            aria-haspopup="menu"
                            aria-expanded={actionsMenuOpen}
                            className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        >
                            <svg {...iconProps} aria-hidden="true">
                                <circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none" />
                                <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
                                <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
                            </svg>
                        </button>

                        {actionsMenuOpen && (
                            <div
                                role="menu"
                                aria-label="Work item bulk actions"
                                className="kardex-popover-in absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-[var(--shadow)]"
                            >
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={handleMarkVisibleClosed}
                                    className="flex min-h-9 w-full items-center px-3 py-1.5 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    Mark visible open items closed
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        clearAllFilters();
                                        setActionsMenuOpen(false);
                                    }}
                                    className="flex min-h-9 w-full items-center px-3 py-1.5 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    Clear active filters
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={handleResetDemo}
                                    className="flex min-h-9 w-full items-center px-3 py-1.5 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    Reset demo work items
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Scoped GitLab Token Filter & Sort Bar + List/Empty Container */}
                <div className="overflow-visible rounded-md border border-[var(--border)] bg-[var(--bg)]">
                    {/* Filter & Sort Toolbar */}
                    <div className="flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--code-bg)] p-2.5 lg:flex-row lg:items-center">
                        <form
                            role="search"
                            aria-label="Filter work items"
                            onSubmit={handleSearchSubmit}
                            className="flex min-w-0 flex-1 items-stretch rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[var(--accent)]"
                        >
                            {/* Recent Searches Dropdown */}
                            <div ref={historyWrapRef} className="relative flex shrink-0 border-r border-[var(--border)]">
                                <button
                                    type="button"
                                    onClick={() => setHistoryMenuOpen((o) => !o)}
                                    aria-label="Recent filter searches"
                                    aria-haspopup="menu"
                                    aria-expanded={historyMenuOpen}
                                    className="flex min-h-9 items-center gap-1 px-2.5 text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    <svg {...iconProps} width={15} height={15} aria-hidden="true">
                                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                                        <path d="M3 3v5h5" />
                                        <path d="M12 7v5l3 2" />
                                    </svg>
                                    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                                        <path d="m6 9 6 6 6-6" />
                                    </svg>
                                </button>

                                {historyMenuOpen && (
                                    <div
                                        role="menu"
                                        aria-label="Recent searches"
                                        className="kardex-popover-in absolute top-full left-0 z-20 mt-1.5 w-64 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-[var(--shadow)]"
                                    >
                                        <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                            Recent searches
                                        </p>
                                        {filterPresets.map((preset) => (
                                            <button
                                                key={preset.id}
                                                type="button"
                                                role="menuitem"
                                                onClick={() => applyPreset(preset)}
                                                className="flex min-h-9 w-full items-center px-3 py-1.5 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                            >
                                                {preset.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Active Token Chips + Search Text Input */}
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 px-2 py-1">
                                {tokens.map((token) => (
                                    <span
                                        key={token.id}
                                        className="inline-flex items-stretch overflow-hidden rounded-sm border border-[var(--border)] bg-[var(--code-bg)] text-xs"
                                    >
                                        <span className="flex items-center border-r border-[var(--border)] bg-[var(--social-bg)] px-2 py-0.5 font-medium text-[var(--text)]">
                                            {token.key}
                                        </span>
                                        <span className="flex items-center border-r border-[var(--border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text)]">
                                            {token.op}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 py-0.5 pr-0.5 pl-2 font-medium text-[var(--text-h)]">
                                            {token.initials && (
                                                <span
                                                    aria-hidden="true"
                                                    className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[9px] font-bold text-[var(--accent)]"
                                                >
                                                    {token.initials}
                                                </span>
                                            )}
                                            <span>{token.value}</span>
                                            <button
                                                type="button"
                                                onClick={() => removeToken(token.id)}
                                                aria-label={`Remove ${token.key} filter: ${token.value}`}
                                                className="flex h-6 w-6 items-center justify-center rounded-sm text-sm leading-none text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                            >
                                                ×
                                            </button>
                                        </span>
                                    </span>
                                ))}

                                <label htmlFor={searchInputId} className="sr-only">
                                    Search or filter work items
                                </label>
                                <input
                                    id={searchInputId}
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder={tokens.length > 0 ? "Search or add filter…" : "Search or filter work items…"}
                                    className="min-h-7 min-w-36 flex-1 bg-transparent px-1 text-xs text-[var(--text-h)] placeholder:text-[var(--text)] focus:outline-none"
                                />
                            </div>

                            {/* Quick Add Token Popover */}
                            <div ref={addFilterWrapRef} className="relative flex shrink-0 items-center border-l border-[var(--border)]">
                                <button
                                    type="button"
                                    onClick={() => setAddFilterOpen((o) => !o)}
                                    aria-label="Add filter token"
                                    aria-haspopup="menu"
                                    aria-expanded={addFilterOpen}
                                    title="Add filter token"
                                    className="flex min-h-9 items-center gap-1 px-2 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    <span aria-hidden="true">+</span>
                                    <span className="hidden sm:inline">Filter</span>
                                </button>

                                {addFilterOpen && (
                                    <div
                                        role="menu"
                                        aria-label="Add filter token"
                                        className="kardex-popover-in absolute top-full right-0 z-20 mt-1.5 max-h-72 w-60 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-[var(--shadow)]"
                                    >
                                        {["Assignee", "Project", "Priority", "Due"].map((group) => (
                                            <div key={group} className="border-b border-[var(--border)] py-1 last:border-b-0">
                                                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                                    {group}
                                                </p>
                                                {addFilterOptions.filter((opt) => opt.group === group).map((opt) => (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        role="menuitem"
                                                        onClick={() => {
                                                            upsertToken(opt);
                                                            setAddFilterOpen(false);
                                                            setStatusMessage(`Added filter ${opt.key} = ${opt.value}.`);
                                                        }}
                                                        className="flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left text-xs text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                    >
                                                        {opt.initials && (
                                                            <span
                                                                aria-hidden="true"
                                                                className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[9px] font-bold text-[var(--accent)]"
                                                            >
                                                                {opt.initials}
                                                            </span>
                                                        )}
                                                        <span>{opt.value}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Clear Button (⊗) */}
                            {(tokens.length > 0 || searchQuery.length > 0) && (
                                <button
                                    type="button"
                                    onClick={clearAllFilters}
                                    aria-label="Clear search and filters"
                                    title="Clear search and filters"
                                    className="flex min-h-9 w-9 shrink-0 items-center justify-center text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    <svg width={15} height={15} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                        <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm3.54 12.12-1.42 1.42L12 13.41l-2.12 2.13-1.42-1.42L10.59 12 8.46 9.88l1.42-1.42L12 10.59l2.12-2.13 1.42 1.42L13.41 12Z" />
                                    </svg>
                                </button>
                            )}

                            {/* Search Submit Button (🔍) */}
                            <button
                                type="submit"
                                aria-label="Apply search filter"
                                className="flex min-h-9 w-9 shrink-0 items-center justify-center border-l border-[var(--border)] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <svg {...iconProps} width={15} height={15} aria-hidden="true">
                                    <circle cx="11" cy="11" r="7" />
                                    <path d="m20 20-3.5-3.5" />
                                </svg>
                            </button>
                        </form>

                        {/* Sort Selector + Direction Toggle */}
                        <div className="flex shrink-0 items-stretch overflow-hidden rounded-sm border border-[var(--border-strong)] bg-[var(--bg)]">
                            <label htmlFor={sortSelectId} className="sr-only">
                                Sort work items by
                            </label>
                            <select
                                id={sortSelectId}
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="min-h-9 bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <option value="created">Created date</option>
                                <option value="due">Due date</option>
                                <option value="updated">Updated date</option>
                                <option value="priority">Priority</option>
                                <option value="title">Title</option>
                            </select>
                            <button
                                type="button"
                                onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                                aria-label={sortDir === "desc" ? "Sort descending — switch to ascending" : "Sort ascending — switch to descending"}
                                title={sortDir === "desc" ? "Sorted descending" : "Sorted ascending"}
                                className="flex min-h-9 w-9 items-center justify-center border-l border-[var(--border)] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                {sortDir === "desc" ? (
                                    <svg {...iconProps} width={15} height={15} aria-hidden="true">
                                        <path d="M11 5h10M11 9h7M11 13h4" />
                                        <path d="m3 17 3 3 3-3M6 4v16" />
                                    </svg>
                                ) : (
                                    <svg {...iconProps} width={15} height={15} aria-hidden="true">
                                        <path d="M11 5h4M11 9h7M11 13h10" />
                                        <path d="m3 7 3-3 3 3M6 4v16" />
                                    </svg>
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Work Items Panel (List or GitLab Empty State) */}
                    <div
                        id={`${tabListBaseId}-panel`}
                        role="tabpanel"
                        aria-labelledby={`${tabListBaseId}-tab-${activeTab}`}
                    >
                        {visibleTasks.length > 0 ? (
                            <ul className="m-0 divide-y divide-[var(--border)] list-none p-0">
                                {visibleTasks.map((task) => {
                                    const isClosed = task.status === "closed";
                                    const isExpanded = expandedTaskId === task.id;
                                    return (
                                        <li key={task.id} className="transition-colors hover:bg-[var(--code-bg)]">
                                            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="flex min-w-0 items-start gap-2.5">
                                                    <label className="flex min-h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center rounded-sm hover:bg-[var(--social-bg)]">
                                                        <input
                                                            type="checkbox"
                                                            checked={isClosed}
                                                            onChange={() => toggleTaskStatus(task.id)}
                                                            aria-label={`Mark ${task.key} ${task.title} as ${isClosed ? "open" : "closed"}`}
                                                            className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
                                                        />
                                                    </label>

                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span
                                                                aria-hidden="true"
                                                                className={
                                                                    isClosed
                                                                        ? "text-[light-dark(#1d4ed8,#60a5fa)]"
                                                                        : "text-[var(--accent)]"
                                                                }
                                                            >
                                                                {isClosed ? (
                                                                    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                                                        <circle cx="12" cy="12" r="9" />
                                                                        <path d="m9 12 2 2 4-4" />
                                                                    </svg>
                                                                ) : (
                                                                    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                                                        <circle cx="12" cy="12" r="9" />
                                                                        <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
                                                                    </svg>
                                                                )}
                                                            </span>

                                                            <button
                                                                type="button"
                                                                onClick={() => setExpandedTaskId((id) => (id === task.id ? null : task.id))}
                                                                aria-expanded={isExpanded}
                                                                className={`min-h-7 rounded-sm text-left text-sm font-semibold transition-colors hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                                                                    isClosed
                                                                        ? "text-[var(--text)] line-through decoration-[var(--border-strong)]"
                                                                        : "text-[var(--text-h)]"
                                                                }`}
                                                            >
                                                                {task.title}
                                                            </button>
                                                        </div>

                                                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text)] tabular-nums">
                                                            <span className="font-mono text-[11px] font-medium text-[var(--text-h)]">
                                                                #{task.key}
                                                            </span>
                                                            <span aria-hidden="true">·</span>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    upsertToken({
                                                                        id: `project-${task.project.toLowerCase().replace(/\s+/g, "-")}`,
                                                                        key: "Project",
                                                                        op: "=",
                                                                        value: task.project,
                                                                        initials: null,
                                                                    })
                                                                }
                                                                className="rounded-sm hover:text-[var(--text-h)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                            >
                                                                {task.project}
                                                            </button>
                                                            <span aria-hidden="true">·</span>
                                                            <span>Stage: {task.stage}</span>
                                                            <span aria-hidden="true">·</span>
                                                            <span>Created {formatShortDate(task.createdAt)}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2 pl-11 sm:shrink-0 sm:pl-0">
                                                    <DueBadge task={task} todayIso={todayIso} weekEndIso={weekEndIso} />
                                                    <PriorityBadge priority={task.priority} />

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            upsertToken({
                                                                id: `assignee-${(task.assigneeEmail || task.assignee).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
                                                                key: "Assignee",
                                                                op: "=",
                                                                value: task.assignee,
                                                                initials: task.assigneeInitials,
                                                                email: task.assigneeEmail || null,
                                                            })
                                                        }
                                                        title={`Filter by ${task.assignee}`}
                                                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--code-bg)] pr-2.5 pl-1 text-[11px] font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                    >
                                                        <span
                                                            aria-hidden="true"
                                                            className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[10px] font-bold text-[var(--accent)]"
                                                        >
                                                            {task.assigneeInitials}
                                                        </span>
                                                        <span className="max-w-28 truncate">{task.assignee}</span>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => toggleTaskStatus(task.id)}
                                                        className="min-h-8 rounded-sm border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                    >
                                                        {isClosed ? "Reopen" : "Close"}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Inline Quick-Edit Drawer Row (Jira/GitLab detail inspect without leaving list) */}
                                            {isExpanded && (
                                                <div className="border-t border-[var(--border)] bg-[var(--code-bg)] px-4 py-3 pl-14">
                                                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                                                        <div className="flex flex-wrap items-center gap-4">
                                                            <span className="text-[var(--text)]">
                                                                Status:{" "}
                                                                <strong className="text-[var(--text-h)]">
                                                                    {isClosed ? "Closed" : "Open"}
                                                                </strong>
                                                            </span>
                                                            <label className="inline-flex items-center gap-2 text-[var(--text)]">
                                                                Priority:
                                                                <select
                                                                    value={task.priority}
                                                                    onChange={(e) => updateTaskPriority(task.id, e.target.value)}
                                                                    className="min-h-8 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                                >
                                                                    {PRIORITIES.map((p) => (
                                                                        <option key={p} value={p}>
                                                                            {p}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            </label>
                                                            <span className="tabular-nums text-[var(--text)]">
                                                                Updated {formatShortDate(task.updatedAt)}
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedTaskId(null)}
                                                            className="min-h-8 rounded-sm px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                                        >
                                                            Done
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            /* GitLab Centred Circular Empty State (Screenshot 2) */
                            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                                <div
                                    aria-hidden="true"
                                    className="flex h-24 w-24 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--social-bg)] text-[var(--text)]"
                                >
                                    <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="11" cy="11" r="7" />
                                        <path d="m20 20-3.5-3.5" />
                                        <path d="M8.5 11h5" />
                                    </svg>
                                </div>
                                <h2 className="!m-0 !mt-5 !text-lg !font-semibold text-[var(--text-h)]">
                                    {activeTab === "open"
                                        ? "There are no open work items matching your filters"
                                        : activeTab === "closed"
                                          ? "No closed work items match your filters"
                                          : "No work items match your filters"}
                                </h2>
                                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text)]">
                                    Adjust or clear your filter tokens, switch status tabs, or create a new work item in one of your projects.
                                </p>
                                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                                    {(tokens.length > 0 || searchQuery.length > 0) && (
                                        <button
                                            type="button"
                                            onClick={clearAllFilters}
                                            className="min-h-9 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                        >
                                            Clear filters
                                        </button>
                                    )}
                                    {activeTab === "open" && closedCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab("closed")}
                                            className="min-h-9 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                        >
                                            View closed ({closedCount})
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => openCreateForProject(projectOptions[0])}
                                        className="min-h-9 rounded-sm bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--bg)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                    >
                                        New work item
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Live Status & Matching API Route Indicator */}
            <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--border)] bg-[var(--code-bg)] px-3.5 py-2 text-xs text-[var(--text)]"
            >
                <span className="inline-flex items-center gap-2 text-[var(--text-h)]">
                    <span aria-hidden="true" className="text-[var(--accent)]">✓</span>
                    {statusMessage}
                </span>
                <span className="tabular-nums">
                    Endpoint: <code>{endpoint}</code>
                </span>
            </div>
        </section>
    );
}

export default TaskWorkspace;
