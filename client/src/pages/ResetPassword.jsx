// #resetpassword?token=*** — finish a password reset.
// The one-time token arrives in the hash query from the reset link on the
// #forgot page; opened directly, the user can paste the token instead.
import { useEffect, useRef, useState } from "react";
import { resetPassword } from "../api/auth";

const inputClass =
  "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

function readTokenFromHash() {
  const hash = window.location.hash || "";
  const q = hash.indexOf("?");
  if (q === -1) return "";
  return new URLSearchParams(hash.slice(q + 1)).get("token") || "";
}

function ResetPassword() {
  const hashToken = readTokenFromHash();
  const [token, setToken] = useState(hashToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const passwordInputRef = useRef(null);
  useEffect(() => { passwordInputRef.current?.focus(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      setStatus("Your password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setStatus("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setStatus("Updating your password…");
    try {
      const { user } = await resetPassword(token.trim(), password);
      setStatus(`Password updated. Signed in as ${user.name}. Opening home…`);
      window.location.hash = "#home";
    } catch (error) {
      setStatus(error.message || "The reset failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-svh w-full flex-1 flex-col text-left">
      <main className="flex min-w-0 w-full flex-1 flex-col items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]">
          <h1 className="text-2xl font-semibold text-[var(--text-h)]">
            Choose a new password
          </h1>
          <p className="mt-2 text-sm text-[var(--text)]">
            {hashToken
              ? "Your reset token was picked up from the link. Set a new password and you will be signed in straight away."
              : "This page was opened directly — paste the one-time token from the reset screen above."}
          </p>

          <form className="mt-5 flex flex-col gap-4" onSubmit={submit} noValidate>
            {!hashToken && (
              <div>
                <label htmlFor="reset-token" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                  Reset token
                </label>
                <input
                  id="reset-token"
                  type="text"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="One-time token from the reset screen"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  className={inputClass}
                />
              </div>
            )}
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
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  minLength={8}
                  required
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
            <div>
              <label htmlFor="reset-confirm" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                Confirm new password
              </label>
              <input
                id="reset-confirm"
                type={showPassword ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat the new password"
                autoComplete="new-password"
                minLength={8}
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

          <p
            role="status"
            aria-live="polite"
            className="mt-4 min-h-5 text-sm text-[var(--text-h)]"
          >
            {status}
          </p>
        </div>
      </main>
    </div>
  );
}

export default ResetPassword
