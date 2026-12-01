/**
 * @file client/src/pages/Login.jsx
 * @description Sign-in page (hash route `#login`). Renders a two-column split layout on desktop (lg:grid-cols-2): left welcome/value-proposition panel (<aside>) and right compact sign-in column (<section>) with recent-login cards, email/password form, and OAuth buttons. No Menu/Header/Footer chrome — App.jsx strips shell on `login`/`signup` routes so the sign-in card owns the full viewport. Global keyboard shortcuts are also disabled on this route.
 *
 * Fits in app: Hash route `#login` (also reachable from Header avatar dropdown → Sign out → #login). Uses `../api/auth` for `signIn` (POST /api/auth/login), `fetchOAuthProviders` (GET /api/auth/providers), `getRecentLogins` (client-only browser localStorage), `getSession` (reads JWT from localStorage/sessionStorage), `saveSession` (writes JWT to storage), `oauthStartUrl` (builds `/api/auth/:provider?mode=login` redirect URL). Reads/writes `localStorage` for `theme`, recent logins, and session token (via `saveSession`). Sets `document.documentElement.dataset.theme` for CSS variable switching.
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-14 (origin branch BigD-Week1, commit "feat: initialise Kanban board SPA client and Express server with UI components and pages")
 * Contributors:
 *   - c24059454 (5 commits)
 *   - c24059454 (3 commits)
 *   - Laurat Koki (1 commit)
 *   - Aiysha Asif (1 commit)
 * Commit history:
 *   2026-11-20 c24059454: Merge origin/UserDashboardSprint2-Laurat into Daniil-Sprint2
 *   2026-11-20 Laurat Koki: Replace the G10/CM6311 placeholder brand with the Kardex logo and name in the sidebar, login page, and browser tab
 *   2026-11-19 c24059454: feat: add OAuth authentication support for GitHub and Cardiff GitLab
 *   2026-11-19 c24059454: feat: replace social login providers with GitLab and GitHub options in login and signup pages
 *   2026-11-18 c24059454: feat: client forgot/reset wiring, helpers, and forgot link
 *   2026-11-18 c24059454: feat: live recent logins on login page
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 *   2026-11-15 c24059454: feat: implement split welcome panel and recent logins on login page
 *   2026-11-14 c24059454: feat: initialise Kanban board SPA client and Express server with UI components and pages
 *
 * SPRINT 4 - Profile picture integration. - Aiysha Asif
 * - Display saved profile pictures on recent login cards.
 * - Reuse the shared UserAvatar component.
 * - Fall back to initials when no profile picture is available.
 * - Synchronise recent login pictures with personal profile settings.
 * - Preserve existing authentication and account-switching functionality.
 */

import { useEffect, useRef, useState } from "react";
import {
    fetchOAuthProviders,
    getRecentLogins,
    getSavedAccounts,
    getSession,
    oauthStartUrl,
    removeRecentLogin,
    removeSavedAccount,
    saveSession,
    signIn,
    verifyAndSwitchAccount,
} from "../api/auth";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { isDarkLikeTheme, resolveEffectiveTheme, usePreferences } from "../utils/preferences";

// SPRINT 4 - Shared profile picture and initials component.
import UserAvatar from "../components/UserAvatar";

// Sign-in screen combining a two-column split layout (left welcome & Kanban
// overview panel inspired by the AnchorFlow desktop sign-in reference; right
// slim sign-in column adapted from Dribbble "Sign in : Sign up" by Masud Rana,
// https://dribbble.com/shots/17808725-Sign-in-Sign-up). Sign-in is wired to the
// real API (POST /api/auth/login); accounts live in the MongoDB database.

// Shared SVG icon props used across all inline icons on this page.
// width/height 16, 24x24 viewBox, currentColor stroke for theme-aware coloring.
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

// Welcome panel feature highlights (3 items) displayed in the left <aside>.
// Each has an id, title, description, and an inline SVG icon.
// Added by c24059454, 2026-11-15 (split welcome panel implementation)
const welcomeFeatures = [
    {
        id: "context",
        title: "Context saved with every task",
        description: "Track cards, stages, and assignees across every Kanban board column.",
        icon: (
            <>
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16M15 4v16M9 11h6" />
            </>
        ),
    },
    {
        id: "handoff",
        title: "Hand off without losing work",
        description: "The next teammate picks up right where you stopped across Project A and Project B.",
        icon: (
            <>
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </>
        ),
    },
    {
        id: "deadlines",
        title: "Stay ahead of every deadline",
        description: "Keep completed items and upcoming due dates organised in one shared calendar.",
        icon: (
            <>
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
            </>
        ),
    },
];

/**
 * Format a last-login ISO timestamp into a human-readable relative string.
 * Used by recent-login cards to show "Active now", "2h ago", "Yesterday", etc.
 * @param {string} isoDate - ISO date string from the API (user.lastLoginAt).
 * @returns {string} Relative label (e.g., "Active now", "2h ago", "Yesterday", "3d ago", or formatted date "12 Jan").
 */
function formatLastLogin(isoDate) {
    if (!isoDate) return "Member";
    const diffMs = Date.now() - new Date(isoDate).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return "Recently";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 5) return "Active now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days}d ago`;
    return new Date(isoDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * Parse an OAuth error message from the URL hash (e.g., `#login?oauthError=...`).
 * Used to surface provider errors after the redirect back from GitLab/GitHub.
 * Cleared on mount via useEffect so it doesn't persist on refresh.
 * @returns {string} Error message or empty string.
 */
// Live recent logins on login page — added by c24059454, 2026-11-18
function readOAuthErrorFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("oauthError") || "";
}

function readEmailFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("email") || "";
}

function readSwitchFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("switch") === "1";
}

/**
 * Login page component.
 * - Checks for an existing session via `getSession()` (reads JWT from localStorage/sessionStorage).
 * - Fetches OAuth provider config (GitLab/GitHub) on mount and reads client-only recent logins from browser storage.
 * - Handles email/password sign-in via `signIn()`, saves session with `saveSession()`.
 * - Manages theme toggle persisted to localStorage and `<html data-theme>`.
 * - Renders recent-login cards from this browser that prefill email and focus password input.
 * - Provides "Forgot password?" link to `#forgot` route.
 * - Renders OAuth buttons that redirect to `/api/auth/:provider?mode=login`.
 * - Displays pop-in toast notifications (errors, success, info) in an aria-live region.
 *
 * SPRINT 4 - Recent login cards display saved profile pictures
 * using the shared UserAvatar component.
 */
function Login() {
    // Check for existing session or prefilled ?email=... switch-account target on initial render.
    const existingSession = getSession(); // a saved session keeps you signed in
    const initialPrefillEmail = readEmailFromHash();
    const initialSwitchAccount = readSwitchFromHash();
    const [email, setEmail] = useState(
        initialSwitchAccount ? "" : (initialPrefillEmail || existingSession?.user?.email || "")
    );
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [remember, setRemember] = useState(true);
    const [busy, setBusy] = useState(false);
    const [sessionConflict, setSessionConflict] = useState(null);
    const [fieldErrors, setFieldErrors] = useState({});
    const [formError, setFormError] = useState("");
    const toastIdRef = useRef(1);
    // Initial toast: surface OAuth error or ?email= switch prompt if present; otherwise stay hidden.
    const [toast, setToast] = useState(() => {
        const oauthError = readOAuthErrorFromHash();
        if (oauthError) return { id: 1, message: oauthError, type: "error" };
        if (initialPrefillEmail) {
            return {
                id: 1,
                message: `Enter the password for ${initialPrefillEmail} to sign in.`,
                type: "info",
            };
        }
        return null;
    });
    const showToast = (message, type = "info") => {
        toastIdRef.current += 1;
        setToast({ id: toastIdRef.current, message, type });
    };
    const [providers, setProviders] = useState(null);
    const [recentUsers, setRecentUsers] = useState(() => getRecentLogins(3));
    const [savedAccounts, setSavedAccounts] = useState(() => getSavedAccounts());
    const emailInputRef = useRef(null); // ref to focus email input when switching to a different account
    const passwordInputRef = useRef(null); // ref to focus password input after selecting a recent login
    const hasPrefillEmailRef = useRef(Boolean(initialPrefillEmail));
    const hasSwitchRef = useRef(initialSwitchAccount);
    const [prefs, updatePrefs] = usePreferences();
    const theme = resolveEffectiveTheme(prefs.theme);

    // Auto-dismiss pop-in toast after 5 seconds.
    useEffect(() => {
        if (!toast) return undefined;
        const timer = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(timer);
    }, [toast]);

    // Clear OAuth error / email / switch query params from hash on mount so they don't persist on refresh,
    // and focus the appropriate input when routed via #login?email=... or #login?switch=1.
    useEffect(() => {
        if (
            window.location.hash.includes("oauthError=") ||
            window.location.hash.includes("email=") ||
            window.location.hash.includes("switch=")
        ) {
            window.history.replaceState(null, "", "#login");
        }
        if (hasSwitchRef.current) {
            emailInputRef.current?.focus();
        } else if (hasPrefillEmailRef.current) {
            passwordInputRef.current?.focus();
        }
    }, []);

    useEffect(() => {
        const syncAccounts = () => {
            setSavedAccounts(getSavedAccounts());
            setRecentUsers(getRecentLogins(3));
        };
        const onStorage = (e) => {
            if (
                !e.key ||
                e.key === "g10.session" ||
                e.key === "g10.savedAccounts" ||
                e.key === "g10.recentLogins" ||

                // SPRINT 4 - Refresh recent login pictures when
                // account-specific profile information changes.
                e.key.startsWith("cm6311_user_profile:")
            ) {
                syncAccounts();
            }
        };
        window.addEventListener("sessionchange", syncAccounts);

        // SPRINT 4 - Listen for profile picture updates.
        window.addEventListener("profilechange", syncAccounts);

        window.addEventListener("storage", onStorage);
        return () => {
            window.removeEventListener("sessionchange", syncAccounts);

            // SPRINT 4 - Clean up the profile change listener.
            window.removeEventListener("profilechange", syncAccounts);

            window.removeEventListener("storage", onStorage);
        };
    }, []);

    // Fetch OAuth provider metadata (labels, base URLs) for GitLab/GitHub buttons.
    // Uses AbortController for cleanup on unmount to avoid state updates on unmounted component.
    // Added by c24059454, 2026-11-19 (OAuth authentication support for GitHub and Cardiff GitLab)
    useEffect(() => {
        const controller = new AbortController();
        fetchOAuthProviders({ signal: controller.signal })
            .then((data) => setProviders(data))
            .catch(() => { });
        return () => controller.abort();
    }, []);

    // Shared input class using CSS variables for theming (light/dark).
    // Uses --border-strong for border, --bg for background, --text-h for text, --accent for focus ring.
    const inputClass =
        "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

    /**
     * Submit handler for the email/password sign-in form.
     * Calls `signIn({ email, password, remember })` → receives `{ user, token }`.
     * Saves session via `saveSession({ user, token }, remember)` where `remember`
     * chooses localStorage (30 days) vs sessionStorage (session only).
     * On success, redirects to `#home` via hash routing.
     * @param {React.FormEvent} e - Form submit event.
     */
    const submitSignIn = async (e) => {
        e.preventDefault();
        const trimmedEmail = email.trim();
        const nextErrors = {};
        if (!trimmedEmail) nextErrors.email = "Enter your email or username.";
        if (!password) nextErrors.password = "Enter your password.";
        setFieldErrors(nextErrors);
        setFormError("");
        if (Object.keys(nextErrors).length > 0) {
            if (nextErrors.email) emailInputRef.current?.focus();
            else if (nextErrors.password) passwordInputRef.current?.focus();
            return;
        }
        setBusy(true);
        setToast(null);
        setSessionConflict(null);
        try {
            const { user, token } = await signIn({ email: trimmedEmail, password, remember });
            saveSession({ user, token }, remember); // tick box decides where the token is kept
            showToast(`Signed in as ${user.name}. Opening home…`, "success");
            window.location.assign("#home");
        } catch (error) {
            const message = error.message || "Sign-in failed. Please try again.";
            if (error?.status === 409) {
                setSessionConflict({
                    identifier: trimmedEmail,
                    message:
                        error.message ||
                        "This account is already signed in on another browser. Please log out from that browser first.",
                });
            } else {
                setFormError(message);
            }
            showToast(message, "error");
        } finally {
            setBusy(false);
        }
    };

    const handleUseDifferentAccount = () => {
        setSessionConflict(null);
        setFieldErrors({});
        setFormError("");
        setEmail("");
        setPassword("");
        setToast(null);
        emailInputRef.current?.focus();
    };

    const logoHref = getSession()?.token ? "#home" : "#login";
    // Prevent unauthenticated logo clicks from jumping into #home as a fallback user.
    const handleLogoClick = (e) => {
        if (!getSession()?.token) {
            e.preventDefault();
            if (window.location.hash !== "#login") {
                window.location.hash = "#login";
            }
        }
    };

    return (
        <div className="grid w-full flex-1 items-stretch gap-6 lg:grid-cols-2 lg:gap-8">
            {toast && (
                <div
                    key={toast.id}
                    role={toast.type === "error" ? "alert" : "status"}
                    aria-live={toast.type === "error" ? "assertive" : "polite"}
                    className={`kardex-toast-in fixed top-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 rounded-lg border bg-[var(--bg)] px-4 py-3 text-sm text-[var(--text-h)] shadow-[var(--shadow)] sm:top-6 sm:right-6 ${toast.type === "error"
                        ? "border-[var(--danger)]/50 border-l-4 border-l-[var(--danger)]"
                        : "border-[var(--accent-border)] border-l-4 border-l-[var(--accent)]"
                        }`}
                >
                    <svg
                        viewBox="0 0 24 24"
                        width={18}
                        height={18}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className={`mt-0.5 shrink-0 ${toast.type === "error"
                            ? "text-[var(--danger)]"
                            : "text-[var(--accent)]"
                            }`}
                    >
                        {toast.type === "error" ? (
                            <>
                                <circle cx="12" cy="12" r="10" />
                                <line x1="12" y1="8" x2="12" y2="12" />
                                <line x1="12" y1="16" x2="12.01" y2="16" />
                            </>
                        ) : (
                            <>
                                <circle cx="12" cy="12" r="10" />
                                <path d="m9 12 2 2 4-4" />
                            </>
                        )}
                    </svg>
                    <p className="m-0 flex-1 text-xs leading-relaxed font-medium text-[var(--text-h)]">
                        {toast.message}
                    </p>
                    <button
                        type="button"
                        onClick={() => setToast(null)}
                        aria-label="Dismiss notification"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-base leading-none text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                        ×
                    </button>
                </div>
            )}
            {/* ---- Section: Left welcome & value-proposition panel (AnchorFlow reference) ----
                Desktop-only: hidden below lg so mobile users land straight on the sign-in
                section, which already carries its own KARDEX logo. */}
            <aside
                aria-label="Workspace overview"
                className="hidden w-full flex-col justify-between gap-8 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-6 text-left shadow-[var(--shadow)] sm:p-8 lg:flex lg:p-10"
            >
                <a
                    href={logoHref}
                    onClick={handleLogoClick}
                    className="flex min-h-9 w-fit items-center gap-2 rounded px-1 py-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                    <img
                        src={theme === "vice" ? kardexViceLogo : kardexLogo}
                        alt=""
                        className="h-6 w-6 shrink-0 rounded-sm object-cover"
                    />
                    <span className={theme === "vice" ? "gta-wordmark text-base leading-none" : "text-sm font-semibold tracking-wide text-[var(--text-h)]"}>KARDEX</span>
                </a>

                <div className="my-auto py-2">
                    <h2 className="!m-0 !text-2xl !leading-snug !font-semibold !tracking-tight text-[var(--text-h)] sm:!text-3xl">
                        Organise every project.
                        <br />
                        Keep every task flowing.
                    </h2>

                    <ul className="m-0 mt-6 flex list-none flex-col gap-4 p-0">
                        {welcomeFeatures.map((feature) => (
                            <li key={feature.id} className="flex items-start gap-3.5">
                                <span
                                    aria-hidden="true"
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--accent)]"
                                >
                                    <svg {...iconProps} aria-hidden="true">
                                        {feature.icon}
                                    </svg>
                                </span>
                                <div>
                                    <p className="text-sm font-semibold text-[var(--text-h)]">{feature.title}</p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text)]">
                                        {feature.description}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>

                <p className="text-xs text-[var(--text)]">
                    A Kanban tracker &amp; project task manager for KARDEX
                </p>
            </aside>

            {/* ---- Section: Right column — compact sign-in flow centered in the right half ---- */}
            <section
                aria-labelledby="login-title"
                className="mx-auto flex w-full max-w-md flex-col justify-center gap-4 text-left sm:max-w-lg"
            >
                {/* Top row: workspace identity (left) + utility theme control (right). */}
                <div className="flex items-center justify-between gap-4">
                    <a
                        href={logoHref}
                        onClick={handleLogoClick}
                        className="flex items-center gap-2 rounded px-1 py-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                        <img
                            src={theme === "vice" ? kardexViceLogo : kardexLogo}
                            alt=""
                            className="h-6 w-6 shrink-0 rounded-sm object-cover"
                        />
                        <span className={theme === "vice" ? "gta-wordmark text-base leading-none" : "text-sm font-semibold tracking-wide text-[var(--text-h)]"}>KARDEX</span>
                    </a>
                    {theme !== "vice" && (
                    <button
                        type="button"
                        onClick={() => updatePrefs({ theme: isDarkLikeTheme(theme) ? "light" : "dark" })}
                        aria-label={isDarkLikeTheme(theme) ? "Switch to light theme" : "Switch to dark theme"}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--code-bg)] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                        {isDarkLikeTheme(theme) ? (
                            <svg {...iconProps} aria-hidden="true">
                                <circle cx="12" cy="12" r="4" />
                                <path d="M12 2v2M12 20v2m-7.07-15.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-15.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41" />
                            </svg>
                        ) : (
                            <svg {...iconProps} aria-hidden="true">
                                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                            </svg>
                        )}
                    </button>
                    )}
                </div>

                {/* Compact greeting block. */}
                <div>
                    <h1
                        id="login-title"
                        className="!m-0 !text-2xl !font-medium !tracking-tight text-[var(--text-h)] sm:!text-3xl"
                    >
                        Welcome back
                    </h1>
                    <p className="mt-1 text-sm text-[var(--accent)]">
                        Sign in to your KARDEX Kanban workspace.
                    </p>
                </div>

                {/* ---- Section: Minimalistic cards for recent logins stored on this browser ---- */}
                <div>
                    <h2 className="!m-0 !text-xs !font-semibold uppercase !tracking-wide text-[var(--text)]">
                        Recent logins
                    </h2>
                    <ul
                        className="m-0 mt-2 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4"
                        aria-label="Recent logins on this browser"
                    >
                        {recentUsers.map((user) => {
                            const isSelected = email.trim().toLowerCase() === user.email.toLowerCase();
                            const isSavedSession = savedAccounts.some(
                                (acct) => acct.user?.email?.toLowerCase() === user.email.toLowerCase()
                            );
                            const handleRecentClick = async () => {
                                setSessionConflict(null);
                                if (!isSavedSession) {
                                    setEmail(user.email);
                                    showToast(`Selected ${user.name}. Enter your password to sign in.`, "info");
                                    passwordInputRef.current?.focus();
                                    return;
                                }
                                setBusy(true);
                                setToast(null);
                                try {
                                    const result = await verifyAndSwitchAccount(user.email);
                                    if (result.ok) {
                                        showToast(`Switched to ${result.user.name}. Opening home…`, "success");
                                        window.location.hash = "#home";
                                        return;
                                    }
                                    setEmail(user.email);
                                    showToast("That session expired. Enter your password to sign in.", "error");
                                    passwordInputRef.current?.focus();
                                } catch {
                                    setEmail(user.email);
                                    showToast(`Selected ${user.name}. Enter your password to sign in.`, "info");
                                    passwordInputRef.current?.focus();
                                } finally {
                                    setBusy(false);
                                }
                            };
                            const handleRemoveRecent = () => {
                                if (isSavedSession) {
                                    removeSavedAccount(user.email);
                                } else {
                                    removeRecentLogin(user.email);
                                }
                                if (isSelected) {
                                    setEmail("");
                                }
                                showToast(`Removed ${user.name} from recent logins on this browser.`, "info");
                            };
                            return (
                                <li key={user.email} className="relative">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        aria-pressed={isSelected}
                                        title={`${user.name} (${user.email})`}
                                        onClick={handleRecentClick}
                                        className={`flex min-h-11 w-full items-center gap-2 rounded-md border py-2 pr-7 pl-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60 ${isSelected
                                            ? "border-[var(--accent)] bg-[var(--accent-bg)]"
                                            : "border-[var(--border)] bg-[var(--code-bg)] hover:border-[var(--border-strong)] hover:bg-[var(--social-bg)]"
                                            }`}
                                    >
                                        {/* SPRINT 4 - Display the account's saved profile picture.
                                            Fall back to initials when no picture is available.
                                            Preserve the existing avatar size and theme styling. */}
                                        <UserAvatar
                                            name={user.name || user.email}
                                            picture={user.picture}
                                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[11px] font-semibold text-[var(--accent)]"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-xs font-medium text-[var(--text-h)]">
                                                {user.name}
                                            </span>
                                            <span className="block truncate text-[11px] text-[var(--text)]">
                                                {isSavedSession ? (
                                                    <span className="font-medium text-[var(--accent)]">Signed in</span>
                                                ) : (
                                                    formatLastLogin(user.lastLoginAt)
                                                )}
                                            </span>
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={handleRemoveRecent}
                                        aria-label={`Remove ${user.name} from recent logins on this browser`}
                                        title="Remove from this browser"
                                        className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-sm text-xs text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
                                    >
                                        ×
                                    </button>
                                </li>
                            );
                        })}
                        <li>
                            <a
                                href="#signup"
                                className="flex h-full min-h-11 w-full items-center justify-center gap-2 rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--code-bg)] px-2.5 py-2 text-xs font-medium text-[var(--text)] no-underline transition-colors hover:border-[var(--accent)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                <svg {...iconProps} aria-hidden="true" width={14} height={14}>
                                    <path d="M12 5v14M5 12h14" />
                                </svg>
                                <span>Add account</span>
                            </a>
                        </li>
                    </ul>
                    {recentUsers.length === 0 && (
                        <p className="mt-1.5 text-xs text-[var(--text)]">
                            Accounts you sign in with on this browser appear here.
                        </p>
                    )}
                </div>

                {/* Divider between recent-login cards and manual entry. */}
                <div className="flex items-center gap-3" aria-hidden="true">
                    <span className="h-px flex-1 bg-[var(--border-strong)]" />
                    <span className="text-xs font-medium uppercase tracking-wide text-[var(--text)]">
                        or sign in with email or username
                    </span>
                    <span className="h-px flex-1 bg-[var(--border-strong)]" />
                </div>

                {/* ---- Section: Separate slim sign-in form card ---- */}
                <div className="rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-5 shadow-[var(--shadow)] sm:p-6">
                    <h2 className="sr-only">Sign in with email or username</h2>
                    {sessionConflict && (
                        <div
                            role="alert"
                            className="mb-4 flex flex-col gap-2.5 rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3.5 text-sm text-[var(--text-h)]"
                        >
                            <p className="m-0 font-medium">{sessionConflict.message}</p>
                            <p className="m-0 text-xs text-[var(--text)]">
                                You can sign in with a different account below.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={handleUseDifferentAccount}
                                    className="inline-flex min-h-9 items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    Sign in with a different account
                                </button>
                            </div>
                        </div>
                    )}
                    {formError && (
                        <p
                            id="login-form-error"
                            role="alert"
                            className="mb-3 rounded-sm border border-[var(--danger)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
                        >
                            {formError}
                        </p>
                    )}
                    <form onSubmit={submitSignIn} noValidate className="flex flex-col gap-3.5">
                        <div>
                            <label
                                htmlFor="login-email"
                                className="mb-1.5 block text-sm font-medium text-[var(--text-h)]"
                            >
                                Email or username
                            </label>
                            <input
                                id="login-email"
                                ref={emailInputRef}
                                type="text"
                                value={email}
                                onChange={(e) => {
                                    const next = e.target.value;
                                    setEmail(next);
                                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: "" }));
                                    if (formError) setFormError("");
                                    if (sessionConflict && next.trim() !== sessionConflict.identifier) {
                                        setSessionConflict(null);
                                    }
                                }}
                                autoComplete="username"
                                required
                                aria-invalid={fieldErrors.email || formError ? "true" : undefined}
                                aria-describedby={
                                    [fieldErrors.email && "login-email-error", formError && "login-form-error"]
                                        .filter(Boolean)
                                        .join(" ") || undefined
                                }
                                className={inputClass}
                            />
                            {fieldErrors.email && (
                                <p id="login-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                                    {fieldErrors.email}
                                </p>
                            )}
                        </div>
                        <div>
                            <label
                                htmlFor="login-password"
                                className="mb-1.5 block text-sm font-medium text-[var(--text-h)]"
                            >
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    id="login-password"
                                    ref={passwordInputRef}
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: "" }));
                                        if (formError) setFormError("");
                                    }}
                                    autoComplete="current-password"
                                    required
                                    aria-invalid={fieldErrors.password || formError ? "true" : undefined}
                                    aria-describedby={
                                        [fieldErrors.password && "login-password-error", formError && "login-form-error"]
                                            .filter(Boolean)
                                            .join(" ") || undefined
                                    }
                                    className={`${inputClass} pr-10`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((s) => !s)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    aria-pressed={showPassword}
                                    aria-controls="login-password"
                                    className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    {showPassword ? (
                                        <svg {...iconProps} aria-hidden="true">
                                            <path d="M3 3l18 18" />
                                            <path d="M10.6 5.2A9.8 9.8 0 0 1 12 5c5 0 9 4.5 9 7 0 .9-1.2 2.6-2.9 3.9M6.6 6.7C4.4 8.1 3 10.2 3 12c0 2.5 4 7 9 7a9.6 9.6 0 0 0 3.4-.6" />
                                            <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                                        </svg>
                                    ) : (
                                        <svg {...iconProps} aria-hidden="true">
                                            <path d="M3 12c0-2.5 4-7 9-7s9 4.5 9 7-4 7-9 7-9-4.5-9-7Z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                            {fieldErrors.password && (
                                <p id="login-password-error" role="alert" className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                                    {fieldErrors.password}
                                </p>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            {/* Label wraps the input (implicit association, no htmlFor needed) so the
                                16px checkbox gets a >=36px tall tap target — WCAG 2.2 target size. */}
                            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5">
                                <input
                                    id="login-remember"
                                    type="checkbox"
                                    checked={remember}
                                    onChange={(e) => setRemember(e.target.checked)}
                                    className="h-4 w-4 accent-[var(--accent)]"
                                />
                                <span className="text-sm text-[var(--text)]">
                                    Remember for 30 days
                                </span>
                            </label>
                            <a
                                href="#forgot"
                                className="inline-flex min-h-9 items-center text-sm text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Forgot password?
                            </a>
                        </div>
                        <div className="flex flex-col gap-2 pt-1">
                            <button
                                type="submit"
                                disabled={busy}
                                className="min-h-10 rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-wait disabled:opacity-60"
                            >
                                {busy ? "Signing in…" : "Sign in"}
                            </button>
                            <button
                                type="button"
                                onClick={() => { window.location.hash = "#signup"; }}
                                className="min-h-10 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Create new account
                            </button>
                        </div>
                    </form>

                    <div className="mt-4 flex items-center gap-3" aria-hidden="true">
                        <span className="h-px flex-1 bg-[var(--border)]" />
                        <span className="text-xs text-[var(--text)]">Or continue with</span>
                        <span className="h-px flex-1 bg-[var(--border)]" />
                    </div>

                    {/* OAuth provider button (GitHub). */}
                    <div className="mt-3 grid grid-cols-1 gap-2.5">
                        {[
                            {
                                id: "github",
                                defaultLabel: "GitHub",
                                defaultHost: "github.com",
                                path: (
                                    <>
                                        <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                                        <path d="M9 18c-4.51 2-5-2-7-2" />
                                    </>
                                ),
                            },
                        ].map((provider) => {
                            const meta = providers?.[provider.id];
                            const label = meta?.label || provider.defaultLabel;
                            const host = meta?.baseUrl ? meta.baseUrl.replace(/^https?:\/\//, "") : provider.defaultHost;
                            return (
                                <button
                                    key={provider.id}
                                    type="button"
                                    onClick={() => window.location.assign(oauthStartUrl(provider.id, "login"))}
                                    title={`Sign in via ${host}`}
                                    aria-label={`Continue with ${label}`}
                                    className="flex min-h-10 items-center justify-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm font-medium text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                >
                                    <svg {...iconProps} aria-hidden="true" strokeWidth={1.6}>
                                        {provider.path}
                                    </svg>
                                    <span>{label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </section>
        </div>
    );
}

export default Login;
