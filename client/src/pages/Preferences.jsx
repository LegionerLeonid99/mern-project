/**
 * client/src/pages/Preferences.jsx
 * Preferences page (#preferences) — user-facing settings for theme, contrast, motion,
 * keyboard shortcuts, confirmations, landing page, layout width, card density, and
 * Kanban board display toggles. All changes persist via localStorage through
 * usePreferences() and apply immediately via CSS variables.
 *
 * App context:
 *   - Reached via the sidebar footer link "Preferences" (Menu.jsx) on the #preferences hash route.
 *   - Renders inside the standard shell (Menu + Header + main + Footer) — not the bare login layout.
 *   - Global keyboard shortcuts (⌘K/Ctrl+K, N, 1-3, P) remain active unless "Allow keyboard shortcuts"
 *     is toggled off here; the shortcut reference table in Section 2 reflects the live state.
 *   - Live Kanban badge preview in Section 1 updates in real time as contrast theme changes.
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 * Contributors:
 *   - c24059454 (1 commit)
 */

/* ---- In-file attribution: core preferences page and all sections — added by c24059454, 2026-11-17 ---- */

import { useEffect, useId, useState } from "react";
import {
    getRecentLogins,
    getSavedAccounts,
    getSession,
    removeRecentLogin,
    removeSavedAccount,
    resendVerification,
    updateSessionUser,
    verifyAndSwitchAccount,
} from "../api/auth";
import { getEmailPreferences, saveEmailPreferences, saveProfile, sendTestEmail } from "../api/profile";
import { notify } from "../utils/toasts";
import { formatDateTime } from "../utils/formatDate";
import { SHORTCUT_GROUPS, openShortcutsModal } from "../utils/shortcuts";
import { usePreferences, useUserProfile } from "../utils/preferences";
import CheatTerminal from "../components/CheatTerminal";

// SPRINT 4 - Shared profile picture component.
import UserAvatar from "../components/UserAvatar";

/**
 * Shared focus ring style for interactive elements — uses the accent CSS variable so
 * focus visibility works in both light and dark themes without hardcoding colors.
 * Applied to buttons, links, inputs, and custom controls to satisfy WCAG 2.4.7 (Focus Visible).
 */
const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

/**
 * Predefined theme options for the Color Mode radio group.
 * Each option provides a live preview swatch (background, sidebar, accent, border)
 * using the exact CSS variable values from index.css so the preview matches reality.
 * - light:  --bg #ffffff, --code-bg #f9fbfa, --accent #00684a, --border #e8edeb
 * - dark:   --bg #0f0f10, --code-bg #080808, --accent #00ed64, --border #2e2e2e
 * - system: follows prefers-color-scheme; preview shows a split gradient.
 * Stored as `prefs.theme` via usePreferences(); applied to <html data-theme="..."> in preferences.js.
 */
const THEME_OPTIONS = [
    {
        id: "light",
        label: "Light",
        description: "Crisp white workspace with Forest Green accents.",
        previewBg: "#ffffff",
        previewSidebar: "#f9fbfa",
        previewAccent: "#00684a",
        previewBorder: "#e8edeb",
    },
    {
        id: "dark",
        label: "Dark",
        description: "Low-glare charcoal canvas with Spring Green accents.",
        previewBg: "#0f0f10",
        previewSidebar: "#080808",
        previewAccent: "#00ed64",
        previewBorder: "#2e2e2e",
    },
    {
        id: "system",
        label: "Match system",
        description: "Follows your OS light or dark appearance automatically.",
        previewBg: "linear-gradient(135deg, #ffffff 50%, #0f0f10 50%)",
        previewSidebar: "linear-gradient(135deg, #f9fbfa 50%, #080808 50%)",
        previewAccent: "#00684a",
        previewBorder: "#5c6c75",
    },
];

const VICE_THEME_OPTION = {
    id: "vice",
    label: "Leonida Sunset",
    description: "Secret Vice Mode palette with twilight neon surfaces.",
    previewBg: "linear-gradient(180deg, #4C5FCA 0%, #CC46A0 55%, #FFA948 100%)",
    previewSidebar: "#1F1F38",
    previewAccent: "#FF885F",
    previewBorder: "#F76685",
    isSecret: true,
};

/**
 * Contrast & color-vision presets that map to CSS variable overrides in index.css:
 * - standard:        MongoDB LeafyGreen palette (default balanced contrast).
 * - high-contrast:   WCAG AAA-level contrast; pure canvas edges, stronger borders.
 * - colorblind-safe: Deuteranopia/Protanopia-safe Kanban status tokens
 *                    (replaces red/green with blue, amber, magenta).
 * Only the IDs are stored in preferences; the actual CSS variable swaps happen
 * in index.css via [data-contrast="..."] attribute selectors on <html>.
 * Stored as `prefs.contrastTheme` via usePreferences().
 */
const CONTRAST_OPTIONS = [
    {
        id: "standard",
        label: "Standard (MongoDB LeafyGreen)",
        description: "Balanced surface hierarchy and standard semantic Kanban colors.",
    },
    {
        id: "high-contrast",
        label: "High Contrast (WCAG AAA)",
        description: "Maximum text contrast, pure canvas edges, and stronger control borders.",
    },
    {
        id: "colorblind-safe",
        label: "Colorblind-Safe Kanban (Deuteranopia / Protanopia)",
        description:
            "Replaces red/green Feature, Bug, and Deadline indicators with distinct blue, amber, and magenta hues.",
    },
];

/**
 * Layout width options controlling the max-width of the content container.
 * - fixed: 1152px centered (max-w-6xl), optimal for reading measures.
 * - fluid: 100% viewport width (max-w-full), maximizes Kanban column visibility.
 * The Preferences component applies this via a ternary on the root section's className.
 * Stored as `prefs.layoutWidth` via usePreferences().
 */
const LAYOUT_WIDTH_OPTIONS = [
    {
        id: "fixed",
        label: "Fixed width (1152px)",
        description: "Centered reading measure suited for focused lists, tasks, and forms.",
    },
    {
        id: "fluid",
        label: "Fluid full-width (100%)",
        description: "Expands across the viewport so multi-column Kanban boards show more cards at once.",
    },
];

/**
 * Card density options controlling Kanban task card padding.
 * - comfortable: standard padding, generous spacing between cards.
 * - compact:   tighter padding, fits more cards per column.
 * Consumed by KanbanBoard.jsx via usePreferences() to adjust card classNames.
 * Stored as `prefs.cardDensity` via usePreferences().
 */
const DENSITY_OPTIONS = [
    {
        id: "comfortable",
        label: "Comfortable",
        description: "Standard card padding and generous spacing between task cards.",
    },
    {
        id: "compact",
        label: "Compact",
        description: "Tighter card padding to fit more Kanban tasks inside each column.",
    },
];

/**
 * Reusable toggle switch row used throughout Preferences for boolean settings.
 * Accessibility: <button role="switch"> with aria-checked, aria-describedby linking
 * to the description paragraph, and an sr-only text label for screen readers.
 * Visual thumb slides via translate-x; colors use CSS variables for theme support.
 * @param {string} id - Unique ID for the switch and its description (aria-describedby).
 * @param {string} label - Primary label shown next to the switch.
 * @param {string} description - Help text linked via aria-describedby.
 * @param {boolean} checked - Current on/off state.
 * @param {function} onToggle - Called with the new boolean value when clicked.
 */
function SwitchRow({ id, label, description, checked, onToggle, disabled = false }) {
    return (
        <div className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
                <label htmlFor={id} className={`block text-sm font-semibold text-[var(--text-h)] ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                    {label}
                </label>
                <p id={`${id}-desc`} className="mt-0.5 text-xs leading-relaxed text-[var(--text)]">
                    {description}
                </p>
            </div>
            <button
                id={id}
                type="button"
                role="switch"
                disabled={disabled}
                aria-checked={checked}
                aria-describedby={`${id}-desc`}
                onClick={() => onToggle(!checked)}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${
                    checked
                        ? "border-[var(--accent-border)] bg-[var(--accent)]"
                        : "border-[var(--border-strong)] bg-[var(--bg)]"
                }`}
            >
                <span className="sr-only">{checked ? "Enabled" : "Disabled"}</span>
                <span
                    aria-hidden="true"
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                        checked
                            ? "translate-x-5 bg-[var(--bg)]"
                            : "translate-x-1 bg-[var(--text)]"
                    }`}
                />
            </button>
        </div>
    );
}

/**
 * Editable display-name and handle form keyed by the active profile identity so
 * switching accounts or editing from Header resets draft inputs cleanly without effects.
 */
function AccountProfileForm({ profile, onSave }) {
    const [nameDraft, setNameDraft] = useState(profile.name);
    const [handleDraft, setHandleDraft] = useState(profile.handle);
    const [error, setError] = useState("");
    const nameInputId = useId();
    const handleInputId = useId();
    const errorId = useId();

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmedName = nameDraft.trim();
        if (trimmedName.length < 2) {
            setError("Display name must be at least 2 characters.");
            return;
        }
        setError("");
        onSave({
            name: trimmedName,
            handle: handleDraft.trim().replace(/^@/, ""),
        });
    };

    return (
        <form onSubmit={handleSubmit} className="mt-5 border-t border-[var(--border)] pt-5" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor={nameInputId} className="mb-1.5 block text-xs font-semibold text-[var(--text-h)]">
                        Display name
                    </label>
                    <input
                        id={nameInputId}
                        type="text"
                        value={nameDraft}
                        onChange={(e) => {
                            setNameDraft(e.target.value);
                            if (error) setError("");
                        }}
                        maxLength={60}
                        aria-invalid={error ? "true" : undefined}
                        aria-describedby={error ? errorId : undefined}
                        className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] ${focusRing}`}
                    />
                    {error && (
                        <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
                            {error}
                        </p>
                    )}
                </div>
                <div>
                    <label htmlFor={handleInputId} className="mb-1.5 block text-xs font-semibold text-[var(--text-h)]">
                        Handle
                    </label>
                    <input
                        id={handleInputId}
                        type="text"
                        value={handleDraft}
                        onChange={(e) => setHandleDraft(e.target.value)}
                        maxLength={40}
                        className={`min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] ${focusRing}`}
                    />
                </div>
            </div>
            <div className="mt-4 flex justify-end">
                <button
                    type="submit"
                    className={`min-h-9 rounded-md bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 ${focusRing}`}
                >
                    Save profile
                </button>
            </div>
        </form>
    );
}

/**
 * Preferences page component — the #preferences hash route settings screen.
 * Consumes usePreferences() for reactive access to all stored settings (localStorage-backed).
 * State:
 *   - prefs: current preferences object (all keys from DEFAULT_PREFERENCES).
 *   - updatePrefs(partial): merges partial changes, persists to localStorage, applies to DOM,
 *     dispatches 'preferenceschange' event for cross-tab sync.
 *   - resetPrefs(): restores all keys to DEFAULT_PREFERENCES.
 *   - statusMessage: transient toast shown after any change; announced via aria-live="polite".
 *   - headingId, landingSelectId: useId() for stable aria-labelledby / htmlFor associations.
 * Layout: single <section className="layout-container"> whose max-width is controlled by
 * prefs.layoutWidth ('fixed' → max-w-6xl, 'fluid' → max-w-full). Card sections inside.
 */
function Preferences() {
    const [prefs, updatePrefs, resetPrefs] = usePreferences();
    const [profile, updateProfile] = useUserProfile();
    const [statusMessage, setStatusMessage] = useState("");
    const [savedAccounts, setSavedAccounts] = useState(() => getSavedAccounts());
    const [recentUsers, setRecentUsers] = useState(() => getRecentLogins(5));
    const [switchingEmail, setSwitchingEmail] = useState("");
    const headingId = useId();
    const landingSelectId = useId();
    const mobileTextSelectId = useId();
    const reminderWindowSelectId = useId();
    const digestFreqSelectId = useId();

    const [emailPrefsState, setEmailPrefsState] = useState(() => ({
        loading: Boolean(getSession()?.token),
        error: "",
        saving: false,
        testing: false,
        smtpConfigured: false,
        mailerMode: "local",
        localInboxUrl: "http://localhost:5001/dev/emails",
        emailVerified: getSession()?.user?.emailVerified !== false,
        preferences: {
            enabled: true,
            dueTaskReminders: true,
            dueReminderWindow: "24h",
            pendingInvitationReminders: true,
            taskAssigned: true,
            mentions: true,
            digestFrequency: "daily",
        },
    }));
    const [resendVerifyBusy, setResendVerifyBusy] = useState(false);

    useEffect(() => {
        let controller = null;
        const loadEmailPrefs = async () => {
            const session = getSession();
            if (!session?.token) {
                setEmailPrefsState((prev) => ({ ...prev, loading: false, error: "" }));
                return;
            }
            controller?.abort();
            controller = new AbortController();
            setEmailPrefsState((prev) => ({ ...prev, loading: true, error: "" }));
            try {
                const data = await getEmailPreferences(controller.signal);
                setEmailPrefsState((prev) => ({
                    ...prev,
                    loading: false,
                    error: "",
                    smtpConfigured: Boolean(data?.smtpConfigured),
                    mailerMode: data?.mailerMode || "local",
                    localInboxUrl: data?.localInboxUrl || prev.localInboxUrl,
                    emailVerified: Boolean(data?.emailVerified),
                    preferences: data?.preferences || prev.preferences,
                }));
                const current = getSession();
                if (
                    current?.user &&
                    Boolean(current.user.emailVerified) !== Boolean(data?.emailVerified)
                ) {
                    updateSessionUser({ emailVerified: Boolean(data?.emailVerified) });
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                setEmailPrefsState((prev) => ({
                    ...prev,
                    loading: false,
                    error: err?.message || "Could not load email notification settings.",
                }));
            }
        };
        loadEmailPrefs();
        window.addEventListener("sessionchange", loadEmailPrefs);
        return () => {
            controller?.abort();
            window.removeEventListener("sessionchange", loadEmailPrefs);
        };
    }, []);

    useEffect(() => {
        const syncSaved = () => {
            setSavedAccounts(getSavedAccounts());
            setRecentUsers(getRecentLogins(5));
        };
        const onStorage = (event) => {
            if (
                !event.key ||
                event.key === "g10.session" ||
                event.key === "g10.savedAccounts" ||
                event.key === "g10.recentLogins" ||
                event.key.startsWith("cm6311_user_profile:")
            ) {
                syncSaved();
            }
        };
        window.addEventListener("sessionchange", syncSaved);
        // SPRINT 4 - Refresh account pictures when profile information changes.
        window.addEventListener("profilechange", syncSaved);
        window.addEventListener("storage", onStorage);
        return () => {
            window.removeEventListener("sessionchange", syncSaved);
            window.removeEventListener("profilechange", syncSaved);
            window.removeEventListener("storage", onStorage);
        };
    }, []);

    const handleEmailPrefUpdate = async (partial, announcement) => {
        const previousPrefs = emailPrefsState.preferences;
        setEmailPrefsState((prev) => ({
            ...prev,
            saving: true,
            preferences: { ...prev.preferences, ...partial },
        }));
        try {
            const data = await saveEmailPreferences(partial);
            setEmailPrefsState((prev) => ({
                ...prev,
                saving: false,
                error: "",
                smtpConfigured: Boolean(data?.smtpConfigured),
                mailerMode: data?.mailerMode || prev.mailerMode,
                localInboxUrl: data?.localInboxUrl || prev.localInboxUrl,
                emailVerified: Boolean(data?.emailVerified),
                preferences: data?.preferences || { ...prev.preferences, ...partial },
            }));
            setStatusMessage(announcement);
            notify(announcement, "success");
        } catch (err) {
            setEmailPrefsState((prev) => ({
                ...prev,
                saving: false,
                preferences: previousPrefs,
            }));
            const msg = err?.message || "Could not save email preferences.";
            setStatusMessage(msg);
            notify(msg, "error");
        }
    };

    const handleSendTestEmail = async () => {
        setEmailPrefsState((prev) => ({ ...prev, testing: true }));
        try {
            const data = await sendTestEmail();
            const inboxUrl = data?.localInboxUrl || emailPrefsState.localInboxUrl;
            const msg = data?.localInbox || data?.mailerMode === "local"
                ? `Test email captured in Local Dev Inbox (${data.to}) — open ${inboxUrl}.`
                : data?.devPreview
                    ? `Test email preview logged for ${data.to}.`
                    : `Test email sent to ${data?.to || profile.email}.`;
            setStatusMessage(msg);
            notify(msg, data?.localInbox || data?.devPreview ? "info" : "success");
        } catch (err) {
            const msg = err?.message || "Could not send test email.";
            setStatusMessage(msg);
            notify(msg, "error");
        } finally {
            setEmailPrefsState((prev) => ({ ...prev, testing: false }));
        }
    };

    const handleResendVerification = async () => {
        setResendVerifyBusy(true);
        try {
            const data = await resendVerification();
            if (data?.alreadyVerified) {
                setEmailPrefsState((prev) => ({ ...prev, emailVerified: true }));
                updateSessionUser({ emailVerified: true });
                notify("Your email address is already verified.", "success");
            } else {
                const msg = "Verification email sent. Check your inbox.";
                setStatusMessage(msg);
                notify(msg, "info");
            }
        } catch (err) {
            const msg = err?.message || "Could not resend verification email.";
            setStatusMessage(msg);
            notify(msg, "error");
        } finally {
            setResendVerifyBusy(false);
        }
    };

    const applyUpdate = (partial, announcement) => {
        // Merge partial preference changes, persist to localStorage, apply CSS variables to <html>,
        // dispatch 'preferenceschange' for cross-tab sync, then show a polite status toast.
        updatePrefs(partial);
        setStatusMessage(announcement);
    };

    const handleReset = () => {
        // Reset all preferences to DEFAULT_PREFERENCES, persist, apply to DOM, and notify.
        resetPrefs();
        setStatusMessage("Preferences reset to workspace defaults.");
    };

    const handleProfileSave = (partial) => {
        updateProfile(partial);
        if (getSession()?.token) {
            const serverUpdates = {};
            if (typeof partial.name === "string" && partial.name.trim().length >= 2) {
                serverUpdates.name = partial.name.trim();
            }
            if (typeof partial.handle === "string") {
                serverUpdates.handle = partial.handle.trim().replace(/^@+/, "");
            }
            if (Object.keys(serverUpdates).length > 0) {
                saveProfile(serverUpdates).catch(() => {});
            }
        }
        setStatusMessage("Profile details updated.");
    };

    const handleCheatUnlocked = (result) => {
        updatePrefs({
            viceUnlocked: true,
            viceReward: result?.reward || null,
            theme: "vice",
        });
        window.dispatchEvent(
            new CustomEvent("vice:cheat-activated", {
                detail: {
                    reward: result?.reward || null,
                    alreadyRedeemed: Boolean(result?.alreadyRedeemed),
                },
            })
        );
        setStatusMessage(
            result?.alreadyRedeemed
                ? "Cheat re-engaged: Leonida Sunset (Vice Mode) is active."
                : "Cheat activated! Leonida VIP Nightlife Pass unlocked and Vice Mode enabled."
        );
    };

    const visibleThemeOptions = prefs.viceUnlocked
        ? [...THEME_OPTIONS, VICE_THEME_OPTION]
        : THEME_OPTIONS;

    const handleSwitchSaved = async (targetEmail, targetName) => {
        setSwitchingEmail(targetEmail);
        try {
            const result = await verifyAndSwitchAccount(targetEmail);
            setSwitchingEmail("");
            if (result.ok) {
                setStatusMessage(`Switched to ${result.user?.name || targetName}.`);
            } else {
                window.location.assign(`#login?email=${encodeURIComponent(targetEmail)}`);
            }
        } catch {
            setSwitchingEmail("");
            setStatusMessage("Could not switch accounts right now.");
        }
    };

    const currentEmail = (profile.email || "").trim().toLowerCase();
    const otherSavedAccounts = savedAccounts.filter(
        (acct) => (acct.user?.email || "").trim().toLowerCase() !== currentEmail
    );
    const savedEmailsSet = new Set(
        savedAccounts.map((acct) => (acct.user?.email || "").trim().toLowerCase())
    );
    const otherRecentUsers = recentUsers.filter((u) => {
        const emailLower = (u.email || "").trim().toLowerCase();
        return emailLower && emailLower !== currentEmail && !savedEmailsSet.has(emailLower);
    });

    return (
        <section
            aria-labelledby={headingId}
            className="layout-container mx-auto w-full max-w-6xl space-y-8 text-left"
        >
            {/* ---- Section: Header & Breadcrumb ---- */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
                <div className="space-y-1.5">
                    <nav aria-label="Preferences breadcrumb">
                        {/* Breadcrumb trail: Workspace (link) / Preferences (current page, aria-current) */}
                        <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-[var(--text)]">
                            <li>
                                <a
                                    href="#home"
                                    className={`inline-flex min-h-6 items-center rounded-sm px-1 hover:text-[var(--text-h)] hover:underline ${focusRing}`}
                                >
                                    Workspace
                                </a>
                            </li>
                            <li aria-hidden="true">/</li>
                            <li>
                                <span aria-current="page" className="font-semibold text-[var(--text-h)]">
                                    Preferences
                                </span>
                            </li>
                        </ol>
                    </nav>
                    <h1
                        id={headingId}
                        className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]"
                    >
                        Preferences
                    </h1>
                    <p className="text-sm text-[var(--text)]">
                        Customize accessibility contrast themes, keyboard shortcuts, layout width, and Kanban board display.
                    </p>
                </div>

                {/* Reset button: restores all preferences to DEFAULT_PREFERENCES via handleReset */}
                <button
                    type="button"
                    onClick={handleReset}
                    className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] ${focusRing}`}
                >
                    Reset to defaults
                </button>
            </div>

            {statusMessage && (
                // Status toast: announced via aria-live="polite" for screen readers; dismissible
                <div
                    role="status"
                    aria-live="polite"
                    className="kardex-toast-in flex items-center justify-between gap-3 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-2.5 text-xs font-medium text-[var(--accent)]"
                >
                    <span>{statusMessage}</span>
                    <button
                        type="button"
                        onClick={() => setStatusMessage("")}
                        aria-label="Dismiss preference confirmation"
                        className={`flex h-6 w-6 items-center justify-center rounded text-current hover:bg-[var(--social-bg)] ${focusRing}`}
                    >
                        ×
                    </button>
                </div>
            )}

            {/* ---- Section 0: Account & Profile ---- */}
            <section
                aria-labelledby="pref-account-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                    <h2 id="pref-account-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                        Account &amp; Profile
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text)]">
                        Signed-in account details, recent login timestamp, and personal workspace display settings.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    {/* SPRINT 4 - Display the active account profile picture. */}
                    <UserAvatar
                        name={profile.name || profile.email}
                        picture={profile.picture}
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--accent-bg)] text-sm font-bold text-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <p className="truncate text-sm font-semibold text-[var(--text-h)]">{profile.name}</p>
                            <span className="truncate text-xs text-[var(--text)]">@{profile.handle}</span>
                        </div>
                        {profile.email && (
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-xs text-[var(--text)]">{profile.email}</p>
                                {getSession()?.token && (
                                    emailPrefsState.emailVerified ? (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                            <span aria-hidden="true">✓</span>
                                            Verified
                                        </span>
                                    ) : (
                                        <>
                                            <span className="inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-h)]">
                                                Unverified
                                            </span>
                                            <button
                                                type="button"
                                                disabled={resendVerifyBusy}
                                                onClick={handleResendVerification}
                                                className={`min-h-7 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] hover:opacity-90 disabled:opacity-60 ${focusRing}`}
                                            >
                                                {resendVerifyBusy ? "Sending…" : "Resend verification"}
                                            </button>
                                        </>
                                    )
                                )}
                            </div>
                        )}
                        <p className="text-xs text-[var(--text)]">
                            Last login:{" "}
                            {profile.lastLoginAt ? (
                                <time dateTime={profile.lastLoginAt} className="font-medium tabular-nums text-[var(--text-h)]">
                                    {formatDateTime(profile.lastLoginAt)}
                                </time>
                            ) : (
                                <span>Not recorded</span>
                            )}
                        </p>
                    </div>
                    {(profile.statusEmoji || profile.statusText) && (
                        <p className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text-h)]">
                            {profile.statusEmoji && <span aria-hidden="true">{profile.statusEmoji}</span>}
                            <span className="truncate">{profile.statusText}</span>
                        </p>
                    )}
                </div>

                <AccountProfileForm
                    key={`${profile.email}:${profile.name}:${profile.handle}`}
                    profile={profile}
                    onSave={handleProfileSave}
                />

                {/* Switch user sub-block: one-click swap for saved sessions + sign-in links for other accounts */}
                <div className="mt-5 border-t border-[var(--border)] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="!m-0 !text-sm !font-semibold text-[var(--text-h)]">Switch user</h3>
                            <p className="mt-0.5 text-xs text-[var(--text)]">
                                Swap between signed-in accounts on this browser or sign in with another account.
                            </p>
                        </div>
                        <a
                            href="#login"
                            className={`inline-flex min-h-9 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--text-h)] no-underline transition-colors hover:bg-[var(--social-bg)] ${focusRing}`}
                        >
                            Add another account
                        </a>
                    </div>

                    {otherSavedAccounts.length > 0 && (
                        <div className="mt-3 space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                Saved on this browser
                            </p>
                            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                                {otherSavedAccounts.map((acct) => {
                                    const acctEmail = acct.user.email;
                                    const isBusy = switchingEmail === acctEmail;
                                    return (
                                        <li
                                            key={acctEmail}
                                            className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5"
                                        >
                                            <div className="flex min-w-0 items-center gap-2.5">
                                                {/* SPRINT 4 - Display the saved account’s own profile picture. */}
                                                <UserAvatar
                                                    name={acct.user.name || acctEmail}
                                                    picture={recentUsers.find((user) => user.email?.trim().toLowerCase() === acctEmail.trim().toLowerCase())?.picture ?? acct.user.picture}
                                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-xs font-bold text-[var(--accent)]"
                                                />
                                                <div className="min-w-0">
                                                    <p className="truncate text-xs font-semibold text-[var(--text-h)]">
                                                        {acct.user.name}
                                                    </p>
                                                    <p className="truncate text-[11px] text-[var(--text)]">
                                                        {acctEmail}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={Boolean(switchingEmail)}
                                                    onClick={() => handleSwitchSaved(acctEmail, acct.user.name)}
                                                    className={`min-h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-60 ${focusRing}`}
                                                >
                                                    {isBusy ? "Swapping…" : "Swap"}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        removeSavedAccount(acctEmail);
                                                        setStatusMessage(`Removed ${acct.user.name} from saved accounts.`);
                                                    }}
                                                    className={`min-h-8 rounded-md border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {otherRecentUsers.length > 0 && (
                        <div className="mt-4 space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                                Recent on this browser
                            </p>
                            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                                {otherRecentUsers.map((u) => (
                                    <li
                                        key={u.id || u.email}
                                        className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5"
                                    >
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            {/* SPRINT 4 - Display the recent account’s own profile picture. */}
                                            <UserAvatar
                                                name={u.name || u.email}
                                                picture={u.picture}
                                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--code-bg)] text-xs font-semibold text-[var(--text-h)]"
                                            />
                                            <div className="min-w-0">
                                                <p className="truncate text-xs font-semibold text-[var(--text-h)]">
                                                    {u.name}
                                                </p>
                                                <p className="truncate text-[11px] text-[var(--text)]">
                                                    {u.email}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            <a
                                                href={`#login?email=${encodeURIComponent(u.email)}`}
                                                className={`inline-flex min-h-8 shrink-0 items-center rounded-md border border-[var(--border-strong)] bg-[var(--code-bg)] px-3 text-xs font-semibold text-[var(--text-h)] no-underline transition-colors hover:bg-[var(--social-bg)] ${focusRing}`}
                                            >
                                                Sign in
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    removeRecentLogin(u.email);
                                                    setStatusMessage(`Removed ${u.name} from recent logins on this browser.`);
                                                }}
                                                className={`min-h-8 rounded-md border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] ${focusRing}`}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </section>

            {/* ---- Section 1: Accessibility & Contrast Themes ---- */}
            <section
                aria-labelledby="pref-accessibility-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                    <h2 id="pref-accessibility-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                        Accessibility &amp; Contrast Themes
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text)]">
                        Tune appearance, WCAG contrast level, colorblind-safe Kanban status tokens, and motion sensitivity.
                    </p>
                </div>

                {/* Color Mode */}
                <fieldset className="m-0 border-0 p-0">
                    {/* Radio group: name="pref-theme" ensures single selection; each option is a label wrapping a hidden input + preview swatch */}
                    <legend className="mb-3 text-sm font-semibold text-[var(--text-h)]">Color Mode</legend>
                    <div
                        className={`grid grid-cols-1 gap-3 ${
                            prefs.viceUnlocked ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
                        }`}
                    >
                        {visibleThemeOptions.map((option) => {
                            const selected = prefs.theme === option.id;
                            return (
                                <label
                                    key={option.id}
                                    className={`relative flex cursor-pointer flex-col gap-2.5 rounded-lg border p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${
                                        selected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-bg)]"
                                            : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="pref-theme"
                                        value={option.id}
                                        checked={selected}
                                        onChange={() =>
                                            applyUpdate({ theme: option.id }, `Color mode set to ${option.label}.`)
                                        }
                                        className="sr-only"
                                    />
                                    <div
                                        aria-hidden="true"
                                        className="flex h-12 overflow-hidden rounded border"
                                        style={{ borderColor: option.previewBorder, background: option.previewBg }}
                                    >
                                        <div
                                            className="w-6 shrink-0 border-r"
                                            style={{
                                                borderColor: option.previewBorder,
                                                background: option.previewSidebar,
                                            }}
                                        />
                                        <div className="flex flex-1 items-center gap-1.5 px-2.5">
                                            <span
                                                className="h-2.5 w-8 rounded-sm"
                                                style={{ background: option.previewAccent }}
                                            />
                                            <span
                                                className="h-2 w-10 rounded-sm opacity-30"
                                                style={{ background: option.previewBorder }}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-h)]">
                                            <span>{option.label}</span>
                                            {option.isSecret && (
                                                <span className="rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--accent)]">
                                                    Secret
                                                </span>
                                            )}
                                        </span>
                                        {selected && (
                                            <span className="rounded-sm bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--bg)]">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs leading-relaxed text-[var(--text)]">{option.description}</p>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                {/* Contrast & Color Vision Preset */}
                <fieldset className="mt-6 border-t border-[var(--border)] pt-5">
                    {/* Radio group: name="pref-contrast"; live Kanban badge preview below updates in real time via CSS variables */}
                    <legend className="mb-3 pt-5 text-sm font-semibold text-[var(--text-h)]">
                        Contrast &amp; Color Vision Preset
                    </legend>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {CONTRAST_OPTIONS.map((option) => {
                            const selected = prefs.contrastTheme === option.id;
                            return (
                                <label
                                    key={option.id}
                                    className={`flex cursor-pointer flex-col justify-between gap-2 rounded-lg border p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${
                                        selected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-bg)]"
                                            : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                                    }`}
                                >
                                    <div>
                                        <input
                                            type="radio"
                                            name="pref-contrast"
                                            value={option.id}
                                            checked={selected}
                                            onChange={() =>
                                                applyUpdate(
                                                    { contrastTheme: option.id },
                                                    `Contrast preset changed to ${option.label}.`
                                                )
                                            }
                                            className="sr-only"
                                        />
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-semibold text-[var(--text-h)]">
                                                {option.label}
                                            </span>
                                            {selected && (
                                                <span className="shrink-0 rounded-sm bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--bg)]">
                                                    Active
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text)]">
                                            {option.description}
                                        </p>
                                    </div>
                                </label>
                            );
                        })}
                    </div>

                    {/* Live Kanban Badge Preview */}
                    <div className="prototype-kanban !mt-4 !rounded-lg border border-[var(--border)] bg-[var(--bg)] !p-3.5">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text)]">
                            Live Kanban Badge Preview
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                            <span className="rounded border border-[var(--kanban-feature)] px-2.5 py-1 font-mono text-[var(--kanban-feature)]">
                                Feature
                            </span>
                            <span className="rounded border border-[var(--kanban-bug)] px-2.5 py-1 font-mono text-[var(--kanban-bug)]">
                                Bug
                            </span>
                            <span className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-1 text-[var(--kanban-due-overdue)]">
                                Overdue
                            </span>
                            <span className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-1 text-[var(--kanban-due-warning)]">
                                Due soon
                            </span>
                            <span className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-1 text-[var(--kanban-due-safe)]">
                                Completed
                            </span>
                        </div>
                    </div>
                </fieldset>

                {/* Reduce Motion */}
                <div className="mt-6 border-t border-[var(--border)] pt-4">
                    {/* Toggle stored as prefs.reduceMotion; applies data-reduce-motion="true" to <html> for CSS animation guards */}
                    <SwitchRow
                        id="pref-reduce-motion"
                        label="Reduce motion"
                        description="Minimize sidebar transitions, modal fades, and Kanban drag/hover animations across the workspace."
                        checked={prefs.reduceMotion}
                        onToggle={(val) =>
                            applyUpdate(
                                { reduceMotion: val },
                                val ? "Reduced motion enabled." : "Reduced motion disabled."
                            )
                        }
                    />
                </div>

                {/* Page Transitions */}
                <div className="mt-4 border-t border-[var(--border)] pt-4">
                    {/* Toggle stored as prefs.pageTransitions; applies data-page-transitions to <html>,
                        which disables the kardex-page-in-* enter keyframes in index.css when off. The
                        Reduce motion setting and the OS prefers-reduced-motion media query also suppress
                        these animations regardless of this switch. */}
                    <SwitchRow
                        id="pref-page-transitions"
                        label="Page transition animations"
                        description="Play a short directional slide-and-fade when switching between workspace pages. Turn off for instant page swaps; CSS-only, so it never adds load time."
                        checked={prefs.pageTransitions}
                        onToggle={(val) =>
                            applyUpdate(
                                { pageTransitions: val },
                                val ? "Page transitions enabled." : "Page transitions disabled."
                            )
                        }
                    />
                </div>
            </section>

            {/* ---- Section 2: Behaviour & Keyboard Shortcuts ---- */}
            <section
                aria-labelledby="pref-behaviour-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div>
                        <h2 id="pref-behaviour-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                            Behaviour &amp; Keyboard Shortcuts
                        </h2>
                        <p className="mt-1 text-xs text-[var(--text)]">
                            Configure keyboard navigation for the workspace, Projects, and Kanban board, plus task deletion safeguards and your default starting view.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={openShortcutsModal}
                        aria-haspopup="dialog"
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-h)] hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] ${focusRing}`}
                    >
                        <span>Open shortcuts overlay</span>
                        <kbd
                            aria-hidden="true"
                            className="rounded border border-[var(--border)] bg-[var(--code-bg)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--text)]"
                        >
                            ?
                        </kbd>
                    </button>
                </div>

                <div className="divide-y divide-[var(--border)]">
                    <SwitchRow
                        id="pref-allow-shortcuts"
                        label="Allow keyboard shortcuts"
                        description="Enable workspace, Projects, and Kanban board shortcuts (press ? anytime to view the full guide). Mobile (< 1024px) behaviour is configured separately in Mobile & Touch Layout below."
                        checked={prefs.allowShortcuts}
                        onToggle={(val) =>
                            applyUpdate(
                                { allowShortcuts: val },
                                val ? "Keyboard shortcuts enabled." : "Keyboard shortcuts disabled."
                            )
                        }
                    />

                    {/* Shortcuts Reference Table */}
                    <div className="py-4">
                        {/* Table rows dimmed via opacity-60 when allowShortcuts=false; headings remain visible for reference */}
                        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                    <tr className="border-b border-[var(--border)] bg-[var(--code-bg)] text-[var(--text)]">
                                        <th scope="col" className="px-3.5 py-2 font-semibold">
                                            Shortcut
                                        </th>
                                        <th scope="col" className="px-3.5 py-2 font-semibold">
                                            Action
                                        </th>
                                        <th scope="col" className="px-3.5 py-2 font-semibold">
                                            Scope
                                        </th>
                                        <th scope="col" className="px-3.5 py-2 text-right font-semibold">
                                            Status
                                        </th>
                                    </tr>
                                </thead>
                                {SHORTCUT_GROUPS.map((group) => (
                                    <tbody key={group.id} className="divide-y divide-[var(--border)]">
                                        <tr className="border-t border-[var(--border)] bg-[var(--code-bg)]/70">
                                            <th
                                                colSpan={4}
                                                scope="colgroup"
                                                className="px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-h)]"
                                            >
                                                {group.title}
                                            </th>
                                        </tr>
                                        {group.shortcuts.map((row) => (
                                            <tr key={row.id} className={prefs.allowShortcuts ? "" : "opacity-60"}>
                                                <td className="px-3.5 py-2.5">
                                                    <kbd className="rounded border border-[var(--border-strong)] bg-[var(--code-bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-h)]">
                                                        {row.keys}
                                                    </kbd>
                                                </td>
                                                <td className="px-3.5 py-2.5 font-medium text-[var(--text-h)]">
                                                    {row.action}
                                                </td>
                                                <td className="px-3.5 py-2.5 text-[var(--text)]">{row.scope}</td>
                                                <td className="px-3.5 py-2.5 text-right">
                                                    <span
                                                        className={`inline-block rounded-sm px-2 py-0.5 text-[11px] font-semibold ${
                                                            prefs.allowShortcuts
                                                                ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                                                                : "bg-[var(--social-bg)] text-[var(--text)]"
                                                        }`}
                                                    >
                                                        {prefs.allowShortcuts ? "Active" : "Disabled"}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                ))}
                            </table>
                        </div>
                    </div>

                    <SwitchRow
                        id="pref-confirm-delete"
                        label="Confirm before deleting tasks"
                        description="Show a confirmation prompt before permanently deleting a task from the Kanban board."
                        checked={prefs.confirmBeforeDelete}
                        onToggle={(val) =>
                            applyUpdate(
                                { confirmBeforeDelete: val },
                                val
                                    ? "Confirmation prompt enabled for task deletion."
                                    : "Confirmation prompt disabled for task deletion."
                            )
                        }
                    />

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
                        <div className="min-w-0 flex-1">
                            <label
                                htmlFor={landingSelectId}
                                className="block text-sm font-semibold text-[var(--text-h)]"
                            >
                                Default landing page
                            </label>
                            <p className="mt-0.5 text-xs text-[var(--text)]">
                                Choose which workspace view opens when you visit the app without a route hash.
                            </p>
                        </div>
                        {/* Select stored as prefs.defaultLandingPage; read by App.jsx on initial route resolution */}
                        <select
                            id={landingSelectId}
                            value={prefs.defaultLandingPage}
                            onChange={(e) =>
                                applyUpdate(
                                    { defaultLandingPage: e.target.value },
                                    `Default landing page updated.`
                                )
                            }
                            className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-h)] ${focusRing}`}
                        >
                            <option value="home">Home Dashboard</option>
                            <option value="kanban">Kanban Board</option>
                            <option value="projects">Projects</option>
                            <option value="tasksitems">Tasks Items</option>
                        </select>
                    </div>
                </div>
            </section>

            {/* ---- Section 3: Layout Width & Kanban Board Display ---- */}
            <section
                aria-labelledby="pref-layout-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                    <h2 id="pref-layout-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                        Layout Width &amp; Kanban Board Display
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text)]">
                        Control container width, card density, and visible Kanban board metadata.
                    </p>
                </div>

                {/* Layout Width */}
                <fieldset className="m-0 border-0 p-0">
                    {/* Radio group: name="pref-layout-width"; selection controls root section max-width className (max-w-6xl vs max-w-full) */}
                    <legend className="mb-3 text-sm font-semibold text-[var(--text-h)]">
                        Workspace &amp; Board Layout Width
                    </legend>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {LAYOUT_WIDTH_OPTIONS.map((option) => {
                            const selected = prefs.layoutWidth === option.id;
                            return (
                                <label
                                    key={option.id}
                                    className={`flex cursor-pointer flex-col gap-2.5 rounded-lg border p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${
                                        selected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-bg)]"
                                            : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="pref-layout-width"
                                        value={option.id}
                                        checked={selected}
                                        onChange={() =>
                                            applyUpdate(
                                                { layoutWidth: option.id },
                                                `Layout width set to ${option.label}.`
                                            )
                                        }
                                        className="sr-only"
                                    />
                                    <div
                                        aria-hidden="true"
                                        className="flex h-10 items-center justify-center rounded border border-[var(--border)] bg-[var(--code-bg)] px-2"
                                    >
                                        <div
                                            className={`grid h-5 grid-cols-4 gap-1 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] p-1 ${
                                                option.id === "fixed" ? "w-2/3" : "w-full"
                                            }`}
                                        >
                                            <span className="rounded-xs bg-[var(--accent)] opacity-80" />
                                            <span className="rounded-xs bg-[var(--accent)] opacity-60" />
                                            <span className="rounded-xs bg-[var(--accent)] opacity-40" />
                                            <span className="rounded-xs bg-[var(--accent)] opacity-80" />
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-semibold text-[var(--text-h)]">
                                            {option.label}
                                        </span>
                                        {selected && (
                                            <span className="rounded-sm bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--bg)]">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs leading-relaxed text-[var(--text)]">{option.description}</p>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                {/* Kanban Card Density */}
                <fieldset className="mt-6 border-t border-[var(--border)] pt-5">
                    {/* Radio group: name="pref-card-density"; consumed by KanbanBoard.jsx via usePreferences() */}
                    <legend className="mb-3 pt-5 text-sm font-semibold text-[var(--text-h)]">
                        Kanban Card Density
                    </legend>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {DENSITY_OPTIONS.map((option) => {
                            const selected = prefs.cardDensity === option.id;
                            return (
                                <label
                                    key={option.id}
                                    className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${
                                        selected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-bg)]"
                                            : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="pref-card-density"
                                        value={option.id}
                                        checked={selected}
                                        onChange={() =>
                                            applyUpdate(
                                                { cardDensity: option.id },
                                                `Kanban card density set to ${option.label}.`
                                            )
                                        }
                                        className="sr-only"
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-semibold text-[var(--text-h)]">
                                            {option.label}
                                        </span>
                                        {selected && (
                                            <span className="rounded-sm bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--bg)]">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs leading-relaxed text-[var(--text)]">{option.description}</p>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                {/* Board Component Visibility Toggles */}
                <div className="mt-6 divide-y divide-[var(--border)] border-t border-[var(--border)] pt-4">
                    {/* Toggle stored as prefs.showDeliverablesBanner; read by KanbanBoard.jsx */}
                    <SwitchRow
                        id="pref-deliverables-banner"
                        label="Show Deliverables & Anchor Links banner above Kanban columns"
                        description="Display presentation, demo, report, and documentation quick links at the top of the Kanban board."
                        checked={prefs.showDeliverablesBanner}
                        onToggle={(val) =>
                            applyUpdate(
                                { showDeliverablesBanner: val },
                                val ? "Deliverables banner shown on Kanban board." : "Deliverables banner hidden on Kanban board."
                            )
                        }
                    />
                    {/* Toggle stored as prefs.showWipLimits; read by KanbanBoard.jsx column headers */}
                    <SwitchRow
                        id="pref-wip-limits"
                        label="Show column task counts & WIP badges"
                        description="Display task counts next to each Kanban stage heading (To Do, In Progress, Review, Done)."
                        checked={prefs.showWipLimits}
                        onToggle={(val) =>
                            applyUpdate(
                                { showWipLimits: val },
                                val ? "Column task counts enabled." : "Column task counts hidden."
                            )
                        }
                    />
                    {/* Toggle stored as prefs.showDeadlineBadges; read by KanbanTaskCard.jsx */}
                    <SwitchRow
                        id="pref-deadline-badges"
                        label="Highlight overdue and upcoming deadlines on task cards"
                        description="Show deadline labels and left-edge warning accents on Kanban task cards."
                        checked={prefs.showDeadlineBadges}
                        onToggle={(val) =>
                            applyUpdate(
                                { showDeadlineBadges: val },
                                val ? "Deadline highlights enabled on cards." : "Deadline highlights hidden on cards."
                            )
                        }
                    />
                </div>
            </section>

            {/* ---- Section 4: Mobile & Touch Layout ----
                All three settings only apply below the lg (1024px) breakpoint:
                mobileShortcuts gates the keydown guards in App.jsx/Header.jsx,
                largeTapTargets + mobileTextScale drive the < 1024px media-query
                rules in index.css via data attributes on <html>. */}
            <section
                aria-labelledby="pref-mobile-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 border-b border-[var(--border)] pb-4">
                    <h2 id="pref-mobile-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                        Mobile &amp; Touch Layout
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text)]">
                        Accessibility options for narrow (&lt; 1024px) mobile layouts — they never change the desktop workspace.
                    </p>
                </div>

                <div className="divide-y divide-[var(--border)]">
                    <SwitchRow
                        id="pref-mobile-shortcuts"
                        label="Keyboard shortcuts on mobile"
                        description="Off by default so phones and touch devices ignore the keyboard shortcuts. Turn on for phones and tablets with a physical keyboard; desktop always follows the main shortcuts setting above."
                        checked={prefs.mobileShortcuts}
                        onToggle={(val) =>
                            applyUpdate(
                                { mobileShortcuts: val },
                                val
                                    ? "Keyboard shortcuts enabled on mobile layouts."
                                    : "Keyboard shortcuts disabled on mobile layouts."
                            )
                        }
                    />
                    <SwitchRow
                        id="pref-large-tap-targets"
                        label="Extra-large tap targets"
                        description="Raise the minimum tap area of buttons, menus, and form fields to 44px on mobile (WCAG 2.5.5 AAA target size). Checkboxes and radios scale to 28px."
                        checked={prefs.largeTapTargets}
                        onToggle={(val) =>
                            applyUpdate(
                                { largeTapTargets: val },
                                val
                                    ? "Extra-large tap targets enabled on mobile."
                                    : "Extra-large tap targets disabled on mobile."
                            )
                        }
                    />
                    {/* Mobile text scale stored as prefs.mobileTextScale; applied via html font-size below lg */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
                        <div className="min-w-0 flex-1">
                            <label
                                htmlFor={mobileTextSelectId}
                                className="block text-sm font-semibold text-[var(--text-h)]"
                            >
                                Mobile text size
                            </label>
                            <p className="mt-0.5 text-xs text-[var(--text)]">
                                Enlarge the base text size for mobile layouts — scales the whole mobile interface by about 10%.
                            </p>
                        </div>
                        <select
                            id={mobileTextSelectId}
                            value={prefs.mobileTextScale}
                            onChange={(e) =>
                                applyUpdate({ mobileTextScale: e.target.value }, "Mobile text size updated.")
                            }
                            className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-h)] ${focusRing}`}
                        >
                            <option value="default">Standard</option>
                            <option value="large">Large (+10%)</option>
                        </select>
                    </div>
                </div>
            </section>

            {/* ---- Section 5: Email Notifications ---- */}
            <section
                aria-labelledby="pref-email-heading"
                className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
            >
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div>
                        <h2 id="pref-email-heading" className="!m-0 !text-base !font-semibold text-[var(--text-h)]">
                            Email Notifications
                        </h2>
                        <p className="mt-1 text-xs text-[var(--text)]">
                            Choose which reminders and activity updates KARDEX sends to your inbox. Saved to your account.
                        </p>
                    </div>
                    {getSession()?.token && (
                        <button
                            type="button"
                            disabled={emailPrefsState.testing || emailPrefsState.loading}
                            onClick={handleSendTestEmail}
                            className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] disabled:opacity-60 ${focusRing}`}
                        >
                            {emailPrefsState.testing ? "Sending test…" : "Send test email"}
                        </button>
                    )}
                </div>

                {!getSession()?.token ? (
                    <p className="text-xs text-[var(--text)]">
                        Sign in to configure account email notifications and test inbox delivery.
                    </p>
                ) : emailPrefsState.loading ? (
                    <p role="status" className="text-xs text-[var(--text)]">
                        Loading email notification preferences…
                    </p>
                ) : (
                    <div className="space-y-4">
                        {emailPrefsState.error && (
                            <p
                                role="alert"
                                className="rounded-md border border-[var(--danger)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
                            >
                                {emailPrefsState.error}
                            </p>
                        )}

                        <div className="divide-y divide-[var(--border)]">
                            <SwitchRow
                                id="pref-email-enabled"
                                label="Enable email notifications"
                                description="Master switch for due-task reminders, pending invitation follow-ups, task assignments, and @mentions. Security emails for password resets and email changes are always sent."
                                checked={emailPrefsState.preferences.enabled}
                                disabled={emailPrefsState.saving}
                                onToggle={(val) =>
                                    handleEmailPrefUpdate(
                                        { enabled: val },
                                        val ? "Email notifications enabled." : "Email notifications paused."
                                    )
                                }
                            />

                            <SwitchRow
                                id="pref-email-due"
                                label="Due task reminders"
                                description="Send a reminder digest for open tasks assigned to you that are overdue or approaching their due date."
                                checked={emailPrefsState.preferences.dueTaskReminders}
                                disabled={!emailPrefsState.preferences.enabled || emailPrefsState.saving}
                                onToggle={(val) =>
                                    handleEmailPrefUpdate(
                                        { dueTaskReminders: val },
                                        val ? "Due task reminder emails enabled." : "Due task reminder emails disabled."
                                    )
                                }
                            />

                            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                                <div className="min-w-0 flex-1">
                                    <label
                                        htmlFor={reminderWindowSelectId}
                                        className="block text-sm font-semibold text-[var(--text-h)]"
                                    >
                                        Due reminder lead time
                                    </label>
                                    <p className="mt-0.5 text-xs text-[var(--text)]">
                                        How far ahead of a task&apos;s due date it is included in your reminder digest.
                                    </p>
                                </div>
                                <select
                                    id={reminderWindowSelectId}
                                    disabled={!emailPrefsState.preferences.enabled || !emailPrefsState.preferences.dueTaskReminders || emailPrefsState.saving}
                                    value={emailPrefsState.preferences.dueReminderWindow}
                                    onChange={(e) =>
                                        handleEmailPrefUpdate(
                                            { dueReminderWindow: e.target.value },
                                            "Due reminder lead time updated."
                                        )
                                    }
                                    className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-h)] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
                                >
                                    <option value="24h">24 hours before</option>
                                    <option value="48h">48 hours before</option>
                                    <option value="7d">7 days before</option>
                                </select>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                                <div className="min-w-0 flex-1">
                                    <label
                                        htmlFor={digestFreqSelectId}
                                        className="block text-sm font-semibold text-[var(--text-h)]"
                                    >
                                        Reminder digest frequency
                                    </label>
                                    <p className="mt-0.5 text-xs text-[var(--text)]">
                                        Controls how often scheduled due-task digests may be sent.
                                    </p>
                                </div>
                                <select
                                    id={digestFreqSelectId}
                                    disabled={!emailPrefsState.preferences.enabled || !emailPrefsState.preferences.dueTaskReminders || emailPrefsState.saving}
                                    value={emailPrefsState.preferences.digestFrequency}
                                    onChange={(e) =>
                                        handleEmailPrefUpdate(
                                            { digestFrequency: e.target.value },
                                            "Reminder digest frequency updated."
                                        )
                                    }
                                    className={`min-h-9 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-h)] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
                                >
                                    <option value="instant">Instant (as tasks enter window)</option>
                                    <option value="daily">Daily digest</option>
                                    <option value="weekly">Weekly digest</option>
                                    <option value="off">Off</option>
                                </select>
                            </div>

                            <SwitchRow
                                id="pref-email-invites"
                                label="Pending invitation reminders"
                                description="Send a gentle follow-up email for project invitations that remain pending after 24 hours."
                                checked={emailPrefsState.preferences.pendingInvitationReminders}
                                disabled={!emailPrefsState.preferences.enabled || emailPrefsState.saving}
                                onToggle={(val) =>
                                    handleEmailPrefUpdate(
                                        { pendingInvitationReminders: val },
                                        val
                                            ? "Pending invitation reminders enabled."
                                            : "Pending invitation reminders disabled."
                                    )
                                }
                            />

                            <SwitchRow
                                id="pref-email-assigned"
                                label="Task assigned to me"
                                description="Email me when a teammate assigns a Kanban task to me."
                                checked={emailPrefsState.preferences.taskAssigned}
                                disabled={!emailPrefsState.preferences.enabled || emailPrefsState.saving}
                                onToggle={(val) =>
                                    handleEmailPrefUpdate(
                                        { taskAssigned: val },
                                        val ? "Task assignment emails enabled." : "Task assignment emails disabled."
                                    )
                                }
                            />

                            <SwitchRow
                                id="pref-email-mentions"
                                label="@Mentions in task comments"
                                description="Email me when someone @mentions me in a task comment."
                                checked={emailPrefsState.preferences.mentions}
                                disabled={!emailPrefsState.preferences.enabled || emailPrefsState.saving}
                                onToggle={(val) =>
                                    handleEmailPrefUpdate(
                                        { mentions: val },
                                        val ? "@Mention emails enabled." : "@Mention emails disabled."
                                    )
                                }
                            />
                        </div>

                        {emailPrefsState.mailerMode === "local" && emailPrefsState.localInboxUrl ? (
                            <p className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]">
                                Local Dev Inbox active (zero-admin, works offline). Open caught emails at{" "}
                                <a
                                    href={emailPrefsState.localInboxUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={`font-semibold text-[var(--accent)] underline underline-offset-2 ${focusRing}`}
                                >
                                    {emailPrefsState.localInboxUrl}
                                </a>.
                            </p>
                        ) : emailPrefsState.mailerMode === "gmail" ? (
                            <p className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]">
                                Gmail SMTP active — emails are delivered directly to recipient inboxes.
                            </p>
                        ) : emailPrefsState.mailerMode === "smtp" ? (
                            <p className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]">
                                Custom SMTP active — emails are delivered via your configured SMTP relay.
                            </p>
                        ) : emailPrefsState.mailerMode === "disabled" ? (
                            <p className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]">
                                Email delivery is currently disabled (<code className="font-mono">EMAIL_ENABLED=false</code>).
                            </p>
                        ) : null}
                    </div>
                )}
            </section>

            {/* ---- Section 6: Secret Code / Cheat Terminal ---- */}
            <CheatTerminal
                prefs={prefs}
                onUnlocked={handleCheatUnlocked}
                onSelectTheme={(themeId, announcement) =>
                    applyUpdate({ theme: themeId }, announcement)
                }
            />
        </section>
    );
}

export default Preferences;