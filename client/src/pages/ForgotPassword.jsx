// #forgot — start a password reset.
// There is no email transport in this project, so the server returns the
// single-use reset token and we render the reset link right on the card.
import { useState } from "react";
import { forgotPassword } from "../api/auth";

const inputClass =
  "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  // null → the email form; { email, token } → the "link ready" panel.
  const [sent, setSent] = useState(null);
  const [copied, setCopied] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setStatus("Preparing your reset link…");
    try {
      const data = await forgotPassword(email);
      setSent({ email: email.trim().toLowerCase(), token: data.resetToken || null });
      setStatus("");
    } catch (error) {
      setStatus(error.message || "Could not start the reset. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const resetLink = sent?.token
    ? `${window.location.origin}${window.location.pathname}#resetpassword?token=${sent.token}`
    : "";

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
    <div className="flex min-h-svh w-full flex-1 flex-col text-left">
      <main className="flex min-w-0 w-full flex-1 flex-col items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]">
          <h1 className="text-2xl font-semibold text-[var(--text-h)]">
            {sent ? "Reset link ready" : "Forgot your password?"}
          </h1>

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
            <>
              <p className="mt-2 text-sm text-[var(--text)]">
                {sent.token
                  ? `A new reset link was generated for ${sent.email}. The old link no longer works.`
                  : `If ${sent.email} has an account, its reset link is ready. If nothing appeared, double-check the address.`}
              </p>

              {sent.token && (
                <div className="mt-4 flex flex-col gap-3">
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

export default ForgotPassword
