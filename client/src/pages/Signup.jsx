/**
 * @file client/src/pages/Signup.jsx
 * @description Account creation page (hash route `#signup`). Same shell as Login: App.jsx hides Menu/Header/Footer for `login` and `signup` routes, so this page carries its own brand row and theme toggle. The form calls POST /api/auth/register and signs the new user straight in, redirecting to `#setup` on success. No recent-logins section (new users have no history).
 *
 * Fits in app: Hash route `#signup` (linked from Login "Create new account" button and "Add account" card). Uses `../api/auth` for `signUp` (POST /api/auth/register), `fetchOAuthProviders` (GET /api/auth/providers), `oauthStartUrl` (builds `/api/auth/:provider?mode=signup` redirect URL), `saveSession` (writes JWT to storage). Reads/writes `localStorage` for `theme`. Sets `document.documentElement.dataset.theme` for CSS variable switching. Client-side validation mirrors server rules in `server/models/User.js` (name ≥2 chars, valid email, password ≥8 chars, password confirmation match).
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-17 (origin branch Daniil-Sprint2, commit "feat: add authentication, user preferences, and dashboard enhancements")
 * Contributors:
 *   - c24059454 (3 commits)
 * Commit history:
 *   2026-11-19 c24059454: feat: add OAuth authentication support for GitHub and Cardiff GitLab
 *   2026-11-19 c24059454: feat: replace social login providers with GitLab and GitHub options in login and signup pages
 *   2026-11-17 c24059454: feat: add authentication, user preferences, and dashboard enhancements
 */

// Account creation page (hash route `#signup`). Same shell as Login: the app
// hides Menu/Header/Footer for `login` and `signup`, so this page carries its
// own brand row and theme toggle. The form calls POST /api/auth/register and
// signs the new user straight in.

import { useEffect, useState } from "react";
import { fetchOAuthProviders, getSession, oauthStartUrl, resendVerification, saveSession, signUp } from "../api/auth";
import { notify } from "../utils/toasts";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { isDarkLikeTheme, resolveEffectiveTheme, usePreferences } from "../utils/preferences";

const iconProps = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round",
    strokeLinejoin: "round",
};

// Minimum rules that must match server/models/User.js so users get feedback
// before the request runs. The server still re-checks everything.
// Validation: fullName ≥2 chars, username (handle) 3-20 chars letters/numbers/._-,
// email format, password ≥8 chars with one capital + one symbol, passwords match.
function validate({ fullName, handle, email, password, confirmPassword }) {
    const errors = {};
    if (fullName.trim().length < 2) errors.fullName = "Enter your full name (2 characters or more).";
    // '@' is decoration (server strips it too), so remove it before checking the simple rule.
    if (!/^[A-Za-z0-9._-]{3,20}$/.test(handle.trim().replace(/^@+/, ""))) errors.handle = "Choose a username of 3 to 20 characters using letters, numbers, dots, underscores, or hyphens.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = "Enter a valid email address.";
    if (password.length < 8) errors.password = "Use at least 8 characters.";
    else if (!/[A-Z]/.test(password)) errors.password = "Include at least one capital letter (A-Z).";
    else if (!/[^A-Za-z0-9]/.test(password)) errors.password = "Include at least one symbol (such as ! ? or #).";
    if (password !== confirmPassword) errors.confirmPassword = "The two passwords do not match.";
    return errors;
}

/**
 * Parse an OAuth error message from the URL hash (e.g., `#signup?oauthError=...`).
 * Used to surface provider errors after the redirect back from GitLab/GitHub.
 * Cleared on mount via useEffect so it doesn't persist on refresh.
 * @returns {string} Error message or empty string.
 */
function readOAuthErrorFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("oauthError") || "";
}

/**
 * Signup page component.
 * - Manages form state for fullName, email, password, confirmPassword.
 * - Client-side validation via `validate()` matching server requirements (name ≥2, valid email, password ≥8, match).
 * - Fetches OAuth provider config (GitLab/GitHub) on mount via useEffect with AbortController cleanup.
 * - Handles sign-up via `signUp({ name, email, password })` → receives `{ user, token }`.
 * - Saves session via `saveSession({ user, token }, remember)` (localStorage if remember, else sessionStorage).
 * - Manages theme toggle persisted to localStorage and `<html data-theme>`.
 * - Renders OAuth buttons that redirect to `/api/auth/:provider?mode=signup`.
 * - Displays field-level validation errors with aria-describedby and status messages in aria-live region.
 */
function Signup() {
    const [prefs, updatePrefs] = usePreferences();
    const theme = resolveEffectiveTheme(prefs.theme);
    const [fullName, setFullName] = useState("");
    const [handle, setHandle] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [remember, setRemember] = useState(true);
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState({}); // field-level validation errors
    const [status, setStatus] = useState(readOAuthErrorFromHash); // initial status from OAuth error in hash
    const [providers, setProviders] = useState(null);
    const [verificationPending, setVerificationPending] = useState(null);
    const [resendBusy, setResendBusy] = useState(false);

    // Clear OAuth error from hash on mount so it doesn't persist on refresh.
    // Runs once on component mount (empty dependency array).
    useEffect(() => {
        if (window.location.hash.includes("oauthError=")) {
            window.history.replaceState(null, "", "#signup");
        }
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

    // Shared input classes using CSS variables for theming (light/dark).
    // inputClass: normal state. errorInputClass: danger border for invalid fields.
    const inputClass =
        "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";
    const errorInputClass =
        "min-h-9 w-full rounded-sm border border-[var(--danger)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

    /**
     * Submit handler for the sign-up form.
     * Runs client-side validation first; if errors, sets them and aborts.
     * Calls `signUp({ name: fullName.trim(), email: email.trim(), password, remember })`.
     * On success, saves session and redirects to `#setup`.
     * @param {React.FormEvent} e - Form submit event.
     */
    const submitSignUp = async (e) => {
        e.preventDefault();
        const found = validate({ fullName, handle, email, password, confirmPassword });
        setErrors(found);
        if (Object.keys(found).length > 0) {
            setStatus("Please fix the highlighted fields.");
            return;
        }
        setBusy(true);
        setStatus("Creating your account…");
        try {
            const result = await signUp({ name: fullName.trim(), handle: handle.trim(), email: email.trim(), password, remember });
            if (result.verificationRequired || !result.token) {
                setVerificationPending({ email: result.user?.email || email.trim().toLowerCase() });
                setStatus("Account created! Check your inbox to verify your email address before signing in.");
                return;
            }
            saveSession({ user: result.user, token: result.token }, remember); // tick box decides where the token is kept
            notify("Account created! Check your email to verify your address.", "info");
            setStatus(`Welcome, ${result.user.name}! Opening workspace setup…`);
            window.location.assign("#setup");
        } catch (error) {
            setStatus(error.message || "Sign-up failed. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    /**
     * Render an error message for a field if it has a validation error.
     * Associates the error with the input via aria-describedby for accessibility.
     * @param {string} key - Error key in the errors object (e.g., "fullName", "email").
     * @param {string} id - Input element ID (e.g., "signup-name").
     * @returns {JSX.Element|null}
     */
    const fieldError = (key, id) =>
        errors[key] ? (
            <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-[var(--danger)]">
                {errors[key]}
            </p>
        ) : null;

    return (
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 text-left">
            {/* Top row: workspace identity (left) + utility theme control (right). */}
            <div className="flex items-center justify-between gap-4">
                <a
                    href={getSession()?.token ? "#home" : "#login"}
                    onClick={(e) => {
                        if (!getSession()?.token) {
                            e.preventDefault();
                            window.location.hash = "#login";
                        }
                    }}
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

            {/* Greeting block. */}
            <div>
                <h1
                    id="signup-title"
                    className="!m-0 !text-2xl !font-medium !tracking-tight text-[var(--text-h)] sm:!text-3xl"
                >
                    Create your account
                </h1>
                <p className="mt-1 text-sm text-[var(--accent)]">
                    Join KARDEX — the Kanban workspace for CM6311 Group 10 — in seconds.
                </p>
            </div>

            {/* ---- Section: Sign-up form card ---- */}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-5 shadow-[var(--shadow)] sm:p-6">
                {verificationPending ? (
                    <div className="space-y-4">
                        <h2 className="!m-0 text-lg font-semibold text-[var(--text-h)]">Verify your email</h2>
                        <p className="text-sm text-[var(--text)]">
                            We sent a verification link to <strong className="text-[var(--text-h)]">{verificationPending.email}</strong>.
                            Open the link in that email to activate your account, then sign in.
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                disabled={resendBusy}
                                onClick={async () => {
                                    setResendBusy(true);
                                    try {
                                        await resendVerification(verificationPending.email);
                                        setStatus("Verification email resent. Please check your inbox.");
                                    } catch (err) {
                                        setStatus(err.message || "Could not resend verification email.");
                                    } finally {
                                        setResendBusy(false);
                                    }
                                }}
                                className="min-h-9 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--text-h)] hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
                            >
                                {resendBusy ? "Sending…" : "Resend verification email"}
                            </button>
                            <a
                                href="#login"
                                className="inline-flex min-h-9 items-center rounded-sm bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--bg)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Go to sign in
                            </a>
                        </div>
                        {status && (
                            <p role="status" aria-live="polite" className="text-xs text-[var(--text-h)]">
                                {status}
                            </p>
                        )}
                    </div>
                ) : (
                <>
                {status && (
                    busy || status.startsWith("Welcome,") ? (
                        <p role="status" aria-live="polite" className="mb-3 text-xs font-medium text-[var(--text-h)]">
                            {status}
                        </p>
                    ) : (
                        <p
                            role="alert"
                            className="mb-3 rounded-sm border border-[var(--danger)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
                        >
                            {status}
                        </p>
                    )
                )}
                <form onSubmit={submitSignUp} noValidate className="flex flex-col gap-3.5">
                    {/* Full name field — required, min 2 chars. */}
                    <div>
                        <label htmlFor="signup-name" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                            Full name
                        </label>
                        <input
                            id="signup-name"
                            type="text"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            autoComplete="name"
                            aria-invalid={errors.fullName ? "true" : undefined}
                            aria-describedby={errors.fullName ? "signup-name-error" : undefined}
                            className={errors.fullName ? errorInputClass : inputClass}
                        />
                        {fieldError("fullName", "signup-name")}
                    </div>
                    {/* Username field — required, unique, 3-20 chars (letters, numbers, . _ -).
                        Stored in the existing User `handle` field; can also be used to sign in. */}
                    <div>
                        <label htmlFor="signup-handle" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                            Username
                        </label>
                        <input
                            id="signup-handle"
                            type="text"
                            value={handle}
                            onChange={(e) => setHandle(e.target.value)}
                            autoComplete="username"
                            maxLength={20}
                            aria-invalid={errors.handle ? "true" : undefined}
                            aria-describedby={errors.handle ? "signup-handle-error" : undefined}
                            className={errors.handle ? errorInputClass : inputClass}
                        />
                        {fieldError("handle", "signup-handle")}
                    </div>
                    {/* Email field — required, valid email format. */}
                    <div>
                        <label htmlFor="signup-email" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                            Email
                        </label>
                        <input
                            id="signup-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            aria-invalid={errors.email ? "true" : undefined}
                            aria-describedby={errors.email ? "signup-email-error" : undefined}
                            className={errors.email ? errorInputClass : inputClass}
                        />
                        {fieldError("email", "signup-email")}
                    </div>
                    {/* Password field — required, min 8 chars, with show/hide toggle. */}
                    <div>
                        <label htmlFor="signup-password" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                            Password
                        </label>
                        <div className="relative">
                            <input
                                id="signup-password"
                                type={showPassword ? "text" : "password"}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                autoComplete="new-password"
                                aria-invalid={errors.password ? "true" : undefined}
                                aria-describedby={errors.password ? "signup-password-error" : undefined}
                                className={`${errors.password ? errorInputClass : inputClass} pr-10`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((s) => !s)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                aria-pressed={showPassword}
                                aria-controls="signup-password"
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
                        {fieldError("password", "signup-password")}
                    </div>
                    {/* Confirm password field — must match password exactly. */}
                    <div>
                        <label
                            htmlFor="signup-confirm"
                            className="mb-1.5 block text-sm font-medium text-[var(--text-h)]"
                        >
                            Confirm password
                        </label>
                        <input
                            id="signup-confirm"
                            type={showPassword ? "text" : "password"}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            autoComplete="new-password"
                            aria-invalid={errors.confirmPassword ? "true" : undefined}
                            aria-describedby={errors.confirmPassword ? "signup-confirm-error" : undefined}
                            className={errors.confirmPassword ? errorInputClass : inputClass}
                        />
                        {fieldError("confirmPassword", "signup-confirm")}
                    </div>
                    {/* Remember me checkbox — controls token storage (localStorage vs sessionStorage).
                        Label wraps the input so the tap target is >=36px tall (WCAG 2.2 target size). */}
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5">
                        <input
                            id="signup-remember"
                            type="checkbox"
                            checked={remember}
                            onChange={(e) => setRemember(e.target.checked)}
                            className="h-4 w-4 accent-[var(--accent)]"
                        />
                        <span className="text-sm text-[var(--text)]">
                            Stay signed in for 30 days
                        </span>
                    </label>
                    {/* Submit and "already have account" buttons. */}
                    <div className="flex flex-col gap-2 pt-1">
                        <button
                            type="submit"
                            disabled={busy}
                            className="min-h-10 rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-wait disabled:opacity-60"
                        >
                            {busy ? "Creating account…" : "Create account"}
                        </button>
                        <a
                            href="#login"
                            className="min-h-10 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-center text-sm font-semibold text-[var(--text-h)] no-underline transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        >
                            I already have an account — sign in
                        </a>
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
                                onClick={() => window.location.assign(oauthStartUrl(provider.id, "signup"))}
                                title={`Sign up via ${host}`}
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
                </>
                )}
            </div>
        </div>
    );
}

export default Signup;