import { useEffect, useRef, useState } from "react";
import { getSession, resendVerification, updateSessionUser, verifyAndSwitchAccount, verifyEmail } from "../api/auth";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { isDarkLikeTheme, resolveEffectiveTheme, usePreferences } from "../utils/preferences";

const inputClass =
  "min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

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

function readTokenFromHash() {
  const hash = window.location.hash || "";
  const q = hash.indexOf("?");
  if (q === -1) return "";
  return new URLSearchParams(hash.slice(q + 1)).get("token") || "";
}

function VerifyEmail() {
  const [prefs, updatePrefs] = usePreferences();
  const theme = resolveEffectiveTheme(prefs.theme);

  const [token, setToken] = useState(readTokenFromHash);
  const [phase, setPhase] = useState(() => (readTokenFromHash() ? "verifying" : "idle")); // idle | verifying | verified | error
  const [message, setMessage] = useState("");
  const [resendEmail, setResendEmail] = useState(() => getSession()?.user?.email || "");
  const [resendBusy, setResendBusy] = useState(false);
  const [resendStatus, setResendStatus] = useState("");
  const [resendError, setResendError] = useState("");
  const tokenInputRef = useRef(null);
  const resendEmailInputRef = useRef(null);

  // Guard against React 19 StrictMode double-invoking verification for the single-use token.
  const attemptedTokenRef = useRef("");

  const runVerify = async (candidateToken) => {
    const clean = String(candidateToken || "").trim();
    if (!clean) {
      setPhase("error");
      setMessage("Please enter a verification token.");
      return;
    }
    setPhase("verifying");
    setMessage("Verifying your email address…");
    try {
      const data = await verifyEmail(clean);
      const session = getSession();
      const verifiedUser = data?.user;
      let nowSignedInAs = null; // set when the session we land on belongs to the verified user
      let switchedAccount = false;
      if (verifiedUser) {
        if (session?.user && session.user.email === verifiedUser.email) {
          updateSessionUser({ emailVerified: true });
          nowSignedInAs = session.user;
        } else {
          // The link belongs to a different account than the current session (or nobody
          // is signed in). Switch to the verified account when its token is saved in
          // this browser, so the workspace you land in belongs to the user who just
          // verified instead of whichever account happened to be active before.
          try {
            const attempt = await verifyAndSwitchAccount(verifiedUser.email);
            if (attempt?.ok && attempt.user) {
              nowSignedInAs = attempt.user;
              switchedAccount = true;
            }
          } catch {
            // Verification succeeded but the automatic switch failed; the page keeps
            // the verified state and offers the manual sign-in CTA below.
          }
        }
      }
      if (nowSignedInAs) {
        setMessage(
          switchedAccount
            ? `You are now signed in as ${nowSignedInAs.name}.`
            : "Your email address has been verified."
        );
        // Land the verified user straight in their own workspace.
        window.setTimeout(() => {
          window.location.hash = "#home";
        }, 1400);
      } else {
        setMessage("Your email address has been verified.");
      }
      setPhase("verified");
    } catch (error) {
      setPhase("error");
      setMessage(error.message || "That verification link is not valid or has expired.");
    }
  };

  useEffect(() => {
    const hashToken = readTokenFromHash();
    if (hashToken && attemptedTokenRef.current !== hashToken) {
      attemptedTokenRef.current = hashToken;
      queueMicrotask(() => {
        runVerify(hashToken);
      });
    }
    const onHashChange = () => {
      const next = readTokenFromHash();
      if (next && attemptedTokenRef.current !== next) {
        attemptedTokenRef.current = next;
        setToken(next);
        runVerify(next);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!token.trim()) {
      setPhase("error");
      setMessage("Please enter a verification token.");
      tokenInputRef.current?.focus();
      return;
    }
    runVerify(token);
  };

  const handleResend = async (e) => {
    e.preventDefault();
    const trimmed = resendEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setResendStatus("");
      setResendError("Please enter a valid account email address.");
      resendEmailInputRef.current?.focus();
      return;
    }
    setResendBusy(true);
    setResendError("");
    setResendStatus("Sending verification email…");
    try {
      const data = await resendVerification(trimmed);
      if (data?.alreadyVerified) {
        updateSessionUser({ emailVerified: true });
        setPhase("verified");
        setMessage("Your email address is already verified.");
        setResendStatus("");
      } else {
        setResendStatus("A new verification email has been sent. Please check your inbox.");
      }
    } catch (error) {
      setResendStatus("");
      setResendError(error.message || "Could not resend the verification email.");
      resendEmailInputRef.current?.focus();
    } finally {
      setResendBusy(false);
    }
  };

  const signedIn = Boolean(getSession()?.token);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 text-left">
      <div className="flex items-center justify-between gap-4">
        <a
          href={signedIn ? "#home" : "#login"}
          className="flex items-center gap-2 rounded px-1 py-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <img
            src={theme === "vice" ? kardexViceLogo : kardexLogo}
            alt=""
            className="h-6 w-6 shrink-0 rounded-sm object-cover"
          />
          <span className={theme === "vice" ? "gta-wordmark text-base leading-none" : "text-sm font-semibold tracking-wide text-[var(--text-h)]"}>
            KARDEX
          </span>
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

      <div className="w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 shadow-[var(--shadow)]">
        <h1 className="text-2xl font-semibold text-[var(--text-h)]">
          {phase === "verified" ? "Email verified" : "Verify your email"}
        </h1>

        {phase === "verifying" && (
          <p role="status" aria-live="polite" className="mt-3 text-sm text-[var(--text)]">
            {message || "Verifying your email address…"}
          </p>
        )}

        {phase === "verified" && (
          <div className="mt-3 space-y-4">
            <p role="status" aria-live="polite" className="text-sm text-[var(--text)]">
              {message} Your account is ready to receive notifications and workspace updates.
            </p>
            <a
              href={signedIn ? "#home" : "#login"}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {signedIn ? "Continue to KARDEX" : "Sign in to KARDEX"}
            </a>
          </div>
        )}

        {(phase === "idle" || phase === "error") && (
          <div className="mt-3 space-y-5">
            {phase === "error" && message && (
              <p
                id="verify-token-error"
                role="alert"
                className="rounded-sm border border-[var(--danger)] bg-[var(--bg)] px-3 py-2 text-sm font-medium text-[var(--danger)]"
              >
                {message}
              </p>
            )}

            <form onSubmit={handleManualSubmit} className="space-y-3" noValidate>
              <div>
                <label htmlFor="verify-token" className="mb-1.5 block text-sm font-medium text-[var(--text-h)]">
                  Verification token
                </label>
                <input
                  id="verify-token"
                  ref={tokenInputRef}
                  type="text"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste the token from your verification email"
                  aria-invalid={phase === "error" && message ? "true" : undefined}
                  aria-describedby={phase === "error" && message ? "verify-token-error" : undefined}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                className="min-h-10 w-full rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Verify email
              </button>
            </form>

            <form onSubmit={handleResend} className="space-y-3 border-t border-[var(--border)] pt-4" noValidate>
              <p className="text-xs font-medium text-[var(--text-h)]">Need a fresh verification link?</p>
              <div>
                <label htmlFor="resend-verify-email" className="mb-1.5 block text-xs font-medium text-[var(--text)]">
                  Account email address
                </label>
                <input
                  id="resend-verify-email"
                  ref={resendEmailInputRef}
                  type="email"
                  value={resendEmail}
                  onChange={(e) => {
                    setResendEmail(e.target.value);
                    if (resendError) setResendError("");
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={resendError ? "true" : undefined}
                  aria-describedby={resendError ? "resend-verify-error" : undefined}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={resendBusy}
                className="min-h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold text-[var(--text-h)] transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
              >
                {resendBusy ? "Sending…" : "Resend verification email"}
              </button>
              {resendError && (
                <p id="resend-verify-error" role="alert" className="text-xs font-medium text-[var(--danger)]">
                  {resendError}
                </p>
              )}
              {resendStatus && (
                <p role="status" aria-live="polite" className="text-xs text-[var(--text-h)]">
                  {resendStatus}
                </p>
              )}
            </form>

            <a
              href={signedIn ? "#home" : "#login"}
              className="inline-flex min-h-9 items-center text-sm text-[var(--accent)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {signedIn ? "Back to workspace" : "Back to sign in"}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export default VerifyEmail;
