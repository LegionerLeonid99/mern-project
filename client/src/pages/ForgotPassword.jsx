/**
 * client/src/pages/ForgotPassword.jsx
 * Purpose: The "Forgot Password" page — lets a user request a one-time password reset link.
 *
 * Where it fits:
 *   This is a bare authentication page (route #forgot) rendered without the sidebar, header,
 *   or footer (see App.jsx). It starts the single-use-token password-reset flow by calling
 *   POST /api/auth/forgot-password. Because the project has no email transport, the server
 *   returns the raw reset token on-screen; this page builds the #resetpassword link and
 *   displays the token for the user to copy. The token is valid for 1 hour and works once.
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-18 (origin branch Daniil-Sprint2, commit "feat: forgot-password and reset-password pages")
 *   Contributors: c24059454 (1 commit)
 */
// #forgot — start a password reset.
// There is no email transport in this project, so the server returns the
// single-use reset token and we render the reset link right on the card.
// Forgot password page — created by c24059454 on 2026-11-18 (branch Daniil-Sprint2, commit "feat: forgot-password and reset-password pages")
import { useEffect, useState } from "react";
import { forgotPassword, getSession } from "../api/auth";
import kardexLogo from "../assets/kardex-logo.png";

/**
 * Shared Tailwind class string for form inputs.
 * Uses CSS custom properties (--border-strong, --bg, --text-h, --text, --accent)
 * so the same class works in both light and dark themes without changes.
 * - min-h-9: minimum height for touch-friendly targets (44px equivalent)
 * - rounded-sm: slight border radius matching the design system
 * - border-[var(--border-strong)]: visible border meeting 3:1 contrast
 * - bg-[var(--bg)]: theme-aware background
 * - text-[var(--text-h)]: high-contrast text for input values
 * - focus-visible:outline-*: accessible focus ring using the accent color
 */
const inputClass =
  "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

/**
 * Shared SVG icon props for the theme-toggle icons — identical 16px stroke
 * icons as Login/Signup so the auth brand row renders the same everywhere.
 */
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

// Light/dark preference lives in localStorage and on <html data-theme>, exactly
// like Login.jsx, Signup.jsx and Menu.jsx.
function getInitialTheme() {
  try {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * ForgotPassword component — bare authentication page rendered at route #forgot.
 * No sidebar, header, or footer (App.jsx strips chrome for auth routes).
 * Starts the single-use-token password-reset flow by calling POST /api/auth/forgot-password.
 * Because there is no email transport, the server returns the raw reset token on-screen;
 * this component builds the #resetpassword link and displays the token for the user to copy.
 * The token is valid for 1 hour and works once.
 */
function ForgotPassword() {
  // Email entered by the user; controlled input bound to the email field.
  const [email, setEmail] = useState("");
  // Loading state while the forgot-password API request is in flight.
  const [busy, setBusy] = useState(false);
  // Status message for errors or progress; announced to screen readers via aria-live.
  const [status, setStatus] = useState("");
  // UI state machine: null = email form; { email, token } = "link ready" panel.
  // token is the raw single-use reset token returned by the server (only for known emails).
  const [sent, setSent] = useState(null);
  // Copied toast state for the "Copy link" button — shows "Copied ✓" for 2.5s.
  const [copied, setCopied] = useState(false);
  // Light/dark toggle state — persisted to localStorage + <html data-theme> like Login/Signup.
  const [theme, setTheme] = useState(getInitialTheme);

  // Apply theme to document root and persist to localStorage on every change
  // (same effect as Login/Signup so the brand-row toggle behaves identically).
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  /**
   * Submit handler for the "Create reset link" form.
   * - Prevents default form submission.
   * - Validates email via browser-native type="email" + required attribute.
   * - Calls forgotPassword(email) which POSTs to /api/auth/forgot-password.
   * - On success: stores the normalized email and resetToken, switches to "link ready" panel.
   * - On failure: sets a user-facing error message (server returns generic "sent: true" for unknown emails).
   * - Finally: clears busy state.
   * @param {React.FormEvent} e - Form submit event
   */
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setStatus("Preparing your reset link…");
    try {
      const data = await forgotPassword(email);
      // Server returns { sent: true, resetToken?: string }.
      // resetToken is only present when the email matches an existing account.
      setSent({ email: email.trim().toLowerCase(), token: data.resetToken || null });
      setStatus("");
    } catch (error) {
      setStatus(error.message || "Could not start the reset. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Builds the full client-side reset link from the token returned by the server.
   * Format: <origin>/<pathname>#resetpassword?token=<token>
   * The ResetPassword page reads the token from the hash query via readTokenFromHash().
   * Using window.location.origin + pathname ensures the link works regardless of base path.
   */
  const resetLink = sent?.token
    ? `${window.location.origin}${window.location.pathname}#resetpassword?token=${sent.token}`
    : "";

  /**
   * Copies the full reset link to the system clipboard.
   * Shows a 2.5s "Copied ✓" toast on the button via the copied state.
   * Falls back to a status message if the browser blocks clipboard access (e.g., insecure context).
   */
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(resetLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatus("Your browser blocked clipboard access — select the token and copy it manually.");
    }
  };

  return (
    // No <main> and no page padding here: App.jsx's chromeHidden shell already wraps
    // standalone auth pages in a padded, centred <main>, so rendering our own main
    // nested landmarks and double-padded the layout on mobile. Root layout matches
    // Signup.jsx (mx-auto max-w-md column inside the shell's main).
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 text-left">
      {/* Top row: workspace identity (left) + utility theme control (right) —
          the same brand row Login/Signup render above their cards. */}
      <div className="flex items-center justify-between gap-4">
        <a
          href={getSession()?.token ? "#home" : "#login"}
          className="flex items-center gap-2 rounded px-1 py-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <img src={kardexLogo} alt="" className="h-6 w-6 shrink-0 rounded-sm" />
          <span className="text-sm font-semibold tracking-wide text-[var(--text-h)]">KARDEX</span>
        </a>
        <button
          type="button"
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--code-bg)] text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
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
        </button>
      </div>

      {/* Card container using theme tokens for light/dark support */}
      <div className="w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]">
          <h1 className="text-2xl font-semibold text-[var(--text-h)]">
            {sent ? "Reset link ready" : "Forgot your password?"}
          </h1>

          {/* --- EMAIL FORM (sent === null) --- */}
          {!sent ? (
            <>
              <p className="mt-2 text-sm text-[var(--text)]">
                Enter the email your account was created with. Because this project
                has no email service yet, the reset link is generated on screen —
                it stays valid for one hour and works once.
              </p>
              <form className="mt-5 flex flex-col gap-4" onSubmit={submit} noValidate>
                <div>
                  <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-10 rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-wait disabled:opacity-60"
                  >
                    {busy ? "Preparing…" : "Create reset link"}
                  </button>
                  <a
                    href="#login"
                    className="inline-flex min-h-9 items-center text-sm text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Back to sign in
                  </a>
                </div>
              </form>
            </>
          ) : (
            // --- LINK READY PANEL (sent !== null) ---
            <>
              <p className="mt-2 text-sm text-[var(--text)]">
                {sent.token
                  ? `A new reset link was generated for ${sent.email}. The old link no longer works.`
                  : `If ${sent.email} has an account, its reset link is ready. If nothing appeared, double-check the address.`}
              </p>

              {sent.token && (
                <div className="mt-4 flex flex-col gap-3">
                  {/* Direct anchor to the reset page — same token in hash query */}
                  <a
                    href={`#resetpassword?token=${sent.token}`}
                    className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    Open reset link
                  </a>
                  <p className="text-xs text-[var(--text)]">
                    Or paste this one-time token into the reset form later:
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-sm border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text-h)]">
                      {sent.token}
                    </code>
                    <button
                      type="button"
                      onClick={copyLink}
                      aria-label="Copy the full reset link"
                      className="min-h-9 shrink-0 rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                      {copied ? "Copied ✓" : "Copy link"}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => { setSent(null); setCopied(false); setStatus(""); }}
                className="mt-4 inline-flex min-h-9 items-center text-sm text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Use a different email
              </button>
            </>
          )}

          {/* Status line — role="status" + aria-live="polite" for screen readers */}
          <p
            role="status"
            aria-live="polite"
            className="mt-4 min-h-5 text-sm text-[var(--text-h)]"
          >
            {status}
          </p>
        </div>
    </div>
  );
}

export default ForgotPassword
