/**
 * client/src/pages/ResetPassword.jsx
 * Purpose: The "Reset Password" page — lets a user set a new password using a one-time token.
 *
 * Where it fits:
 *   This is a bare authentication page (route #resetpassword?token=***) rendered without
 *   the sidebar, header, or footer (see App.jsx). It completes the single-use-token
 *   password-reset flow by calling POST /api/auth/reset-password with the token and new
 *   password. The token arrives in the URL hash query from the #forgot page link; if the
 *   page is opened directly, the user can paste the token manually. On success, the
 *   server returns a fresh JWT and the user object; this page redirects to #home.
 *
 * Authorship (from git history across all team branches):
 *   Created by c24059454 on 2026-11-18 (origin branch Daniil-Sprint2, commit "feat: forgot-password and reset-password pages")
 *   Contributors: c24059454 (1 commit)
 */
// #resetpassword?token=*** — finish a password reset.
// The one-time token arrives in the hash query from the reset link on the
// #forgot page; opened directly, the user can paste the token instead.
// Reset password page — created by c24059454 on 2026-11-18 (branch Daniil-Sprint2, commit "feat: forgot-password and reset-password pages")
import { useEffect, useRef, useState } from "react";
import { getSession, resetPassword } from "../api/auth";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { isDarkLikeTheme, resolveEffectiveTheme, usePreferences } from "../utils/preferences";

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

/**
 * Extracts the `token` query parameter from the URL hash.
 * The reset link format is: <origin>/<pathname>#resetpassword?token=<token>
 * Returns empty string if no token is present.
 * This allows the page to work both when clicked from the reset link (token in hash)
 * and when opened directly (user pastes token manually).
 */
function readTokenFromHash() {
  const hash = window.location.hash || "";
  const q = hash.indexOf("?");
  if (q === -1) return "";
  return new URLSearchParams(hash.slice(q + 1)).get("token") || "";
}

/**
 * ResetPassword component — bare authentication page rendered at route #resetpassword?token=***.
 * No sidebar, header, or footer (App.jsx strips chrome for auth routes).
 * Completes the single-use-token password-reset flow by calling POST /api/auth/reset-password
 * with the token and new password.
 * The token arrives in the URL hash query from the #forgot page link; if the page is opened
 * directly, the user can paste the token manually.
 * On success, the server returns a fresh JWT and the user object; this page redirects to #home.
 */
function ResetPassword() {
  // Token extracted from the URL hash (if the user clicked the reset link).
  // If empty, the user must paste the token manually in the visible token input.
  const hashToken = readTokenFromHash();
  // Local token state — either from hash or manually entered.
  const [token, setToken] = useState(hashToken);
  // New password entered by the user.
  const [password, setPassword] = useState("");
  // Confirm password — must match `password` exactly.
  const [confirm, setConfirm] = useState("");
  // Show/hide toggle for both password fields (syncs for UX).
  const [showPassword, setShowPassword] = useState(false);
  // Loading state while the reset-password API request is in flight.
  const [busy, setBusy] = useState(false);
  // Status message for errors or progress; announced to screen readers via aria-live.
  const [status, setStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [errorField, setErrorField] = useState("");
  const tokenInputRef = useRef(null);
  const confirmInputRef = useRef(null);
  // Light/dark toggle state — unified with workspace preferences.
  const [prefs, updatePrefs] = usePreferences();
  const theme = resolveEffectiveTheme(prefs.theme);
  // Ref to the password input for auto-focus on mount.
  const passwordInputRef = useRef(null);

  // Sync token if user navigates to a new #resetpassword?token=... while mounted.
  useEffect(() => {
    const onHashChange = () => {
      const next = readTokenFromHash();
      if (next) setToken(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Focus the password field on mount for better UX.
  // Runs once after initial render (empty dependency array).
  useEffect(() => { passwordInputRef.current?.focus(); }, []);

  /**
   * Submit handler: validates password strength and match, calls the API,
   * and on success returns to the login page pre-filled with the account email
   * so the user signs in with the NEW password (no auto-login after a reset).
   * Validation rules (matching Signup and the server's checkPasswordStrength):
   * - Password must be at least 8 characters, with a capital letter and a symbol.
   * - Password and confirm must match exactly.
   * @param {React.FormEvent} e - Form submit event
   */
  const submit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setErrorField("");
    if (!hashToken && !token.trim()) {
      setErrorField("token");
      setErrorMsg("Enter the one-time reset token.");
      tokenInputRef.current?.focus();
      return;
    }
    if (password.length < 8) {
      setErrorField("password");
      setErrorMsg("Your password must be at least 8 characters.");
      passwordInputRef.current?.focus();
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setErrorField("password");
      setErrorMsg("Your password must include at least one capital letter (A-Z).");
      passwordInputRef.current?.focus();
      return;
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      setErrorField("password");
      setErrorMsg("Your password must include at least one symbol (such as ! ? or #).");
      passwordInputRef.current?.focus();
      return;
    }
    if (password !== confirm) {
      setErrorField("confirm");
      setErrorMsg("The two passwords do not match.");
      confirmInputRef.current?.focus();
      return;
    }
    setBusy(true);
    setStatus("Updating your password…");
    try {
      // Calls POST /api/auth/reset-password with { token, password }.
      // Server validates the single-use token (hashed, 1-hour TTL), applies password rules,
      // clears the token, and REVOKES any active session — it returns { user, reset: true }
      // and no JWT, so the account must sign in again with the new password.
      const { user } = await resetPassword(token.trim(), password);
      setStatus("Password updated. Please sign in with your new password.");
      // Send the user to the login page with the email pre-filled; Login.jsx auto-focuses
      // the password field for this ?email= route.
      window.location.hash = user?.email ? `#login?email=${encodeURIComponent(user.email)}` : "#login";
    } catch (error) {
      setStatus("");
      setErrorField("form");
      setErrorMsg(error.message || "The reset failed. Please try again.");
      setBusy(false);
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
          <img
            src={theme === "vice" ? kardexViceLogo : kardexLogo}
            alt=""
            className="h-6 w-6 shrink-0 rounded-sm object-cover"
          />
          <span className={theme === "vice" ? "gta-wordmark text-base leading-none" : "text-sm font-semibold tracking-wide text-[var(--text-h)]"}>KARDEX</span>
        </a>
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
      </div>

      {/* Card container using theme tokens for light/dark support */}
      <div className="w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]">
          <h1 className="text-2xl font-semibold text-[var(--text-h)]">
            Choose a new password
          </h1>
          <p className="mt-2 text-sm text-[var(--text)]">
            {hashToken
              ? "Your reset token was picked up from the link. Set a new password, then sign in with it on the login page."
              : "This page was opened directly — paste the one-time token from the reset screen above."}
          </p>

          <form className="mt-5 flex flex-col gap-4" onSubmit={submit} noValidate>
            {/* Token input — only shown when the page was opened directly (no hash token) */}
            {!hashToken && (
              <div>
                <label htmlFor="reset-token" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                  Reset token
                </label>
                <input
                  id="reset-token"
                  ref={tokenInputRef}
                  type="text"
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (errorField === "token" || errorField === "form") {
                      setErrorField("");
                      setErrorMsg("");
                    }
                  }}
                  placeholder="One-time token from the reset screen"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  aria-invalid={errorField === "token" || errorField === "form" ? "true" : undefined}
                  aria-describedby={errorMsg && (errorField === "token" || errorField === "form") ? "reset-error" : undefined}
                  className={inputClass}
                />
              </div>
            )}

            {/* New password field with show/hide toggle button */}
            <div>
              <label htmlFor="reset-password" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                New password
              </label>
              <div className="relative">
                <input
                  id="reset-password"
                  ref={passwordInputRef}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorField === "password" || errorField === "form") {
                      setErrorField("");
                      setErrorMsg("");
                    }
                  }}
                  placeholder="At least 8 characters, one capital letter, one symbol"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  aria-invalid={errorField === "password" ? "true" : undefined}
                  aria-describedby={errorMsg && errorField === "password" ? "reset-error" : undefined}
                  className={`${inputClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  aria-controls="reset-password"
                  className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-[var(--text)] transition-colors hover:bg-[var(--social-bg)] hover:text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {showPassword ? (
                      <>
                        <path d="M3 3l18 18" />
                        <path d="M10.6 5.2A9.8 9.8 0 0 1 12 5c5 0 9 4.5 9 7 0 .9-1.2 2.6-2.9 3.9M6.6 6.7C4.4 8.1 3 10.2 3 12c0 2.5 4 7 9 7a9.6 9.6 0 0 0 3.4-.6" />
                        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                      </>
                    ) : (
                      <>
                        <path d="M3 12c0-2.5 4-7 9-7s9 4.5 9 7-4 7-9 7-9-4.5-9-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </svg>
                </button>
              </div>
            </div>

            {/* Confirm new password field — mirrors show/hide state */}
            <div>
              <label htmlFor="reset-confirm" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                Confirm new password
              </label>
              <input
                id="reset-confirm"
                ref={confirmInputRef}
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  if (errorField === "confirm") {
                    setErrorField("");
                    setErrorMsg("");
                  }
                }}
                placeholder="Repeat the new password"
                autoComplete="new-password"
                minLength={8}
                required
                aria-invalid={errorField === "confirm" ? "true" : undefined}
                aria-describedby={errorMsg && errorField === "confirm" ? "reset-error" : undefined}
                className={inputClass}
              />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-wait disabled:opacity-60"
              >
                {busy ? "Updating…" : "Set new password"}
              </button>
              <a
                href="#login"
                className="inline-flex min-h-9 items-center text-sm text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Back to sign in
              </a>
            </div>
          </form>

          {errorMsg && (
            <p
              id="reset-error"
              role="alert"
              className="mt-4 rounded-sm border border-[var(--danger)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
            >
              {errorMsg}
            </p>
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

export default ResetPassword
