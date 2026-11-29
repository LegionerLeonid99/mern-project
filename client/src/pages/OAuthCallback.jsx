/**
 * client/src/pages/OAuthCallback.jsx
 * OAuth callback landing page (#oauth?code=...) — redeems the single-use
 * exchange code from the server redirect (GitHub), stores the returned JWT
 * via exchangeOAuthCode(), then navigates to #home on success or shows an error with a
 * "Back to sign in" link on failure.
 *
 * App context:
 *   - Server redirects here after OAuth consent: /api/auth/:provider/callback?code=...&from=login|signup
 *     The server rewrites the code into the hash fragment so this client route receives it.
 *   - Renders a bare centred card (no Menu, Header, Footer) — same chrome-less layout as Login/Signup.
 *   - Global keyboard shortcuts are disabled on the login/signup routes (App.jsx guard).
 *   - On success, the JWT is persisted to localStorage/sessionStorage by exchangeOAuthCode()
 *     and the user is routed to #home; on failure, the error is surfaced with a retry link.
 *
 * Authorship (from git history across all team branches):
 * Created by c24059454 on 2026-11-19 (origin branch Daniil-Sprint2, commit "feat: add OAuth authentication support for GitHub and Cardiff GitLab")
 * Contributors:
 *   - c24059454 (1 commit)
 */

/* ---- In-file attribution: OAuth callback page and code exchange — added by c24059454, 2026-11-19 ---- */

import { useEffect, useState } from "react";
import { exchangeOAuthCode, getSession } from "../api/auth";
import { getProfile } from "../api/profile";
import { saveUserProfile } from "../utils/preferences";
import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { resolveEffectiveTheme, usePreferences } from "../utils/preferences";

/**
 * Parses the OAuth exchange code and error from the URL hash fragment.
 * The server redirect places `code` and optional `oauthError` in the hash query string.
 * @returns {{code: string, oauthError: string}} Extracted parameters (empty strings if absent).
 */
function readParamsFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    const params = new URLSearchParams(query);
    return {
        code: params.get("code") || "",
        oauthError: params.get("oauthError") || "",
    };
}

/**
 * OAuthCallback component — consumes the exchange code from the hash, calls the API to
 * redeem it for a JWT session, then redirects to #home on success or displays an error.
 * State:
 *   - code/oauthError: read once from hash via lazy useState initializer (readParamsFromHash).
 *   - error: derived from oauthError or missing code; set to API error message on exchange failure.
 * Effects:
 *   - Runs once when code exists and no oauthError: calls exchangeOAuthCode(code, true)
 *     (remember=true persists to localStorage). On success, replaces hash with #home.
 *     Cleanup sets `cancelled` flag to ignore stale responses if component unmounts.
 * Render:
 *   - Error state: red alert box with message + "Back to sign in" link to #login.
 *   - Pending state: "Completing sign-in…" with aria-live="polite" status text.
 */
function OAuthCallback() {
    const [prefs] = usePreferences();
    const effectiveTheme = resolveEffectiveTheme(prefs.theme);
    const [{ code, oauthError }] = useState(readParamsFromHash);
    const [isSessionConflict, setIsSessionConflict] = useState(false);
    const [error, setError] = useState(() => {
        // Initial error: server-provided oauthError takes precedence; otherwise "Missing code" if no code.
        if (oauthError) return oauthError;
        if (!code) return "Missing OAuth sign-in code. Please try signing in again.";
        return "";
    });

    useEffect(() => {
        // Guard: only run exchange when we have a code and no server error.
        if (!code || oauthError) return undefined;
        let cancelled = false;
        exchangeOAuthCode(code, true) // remember=true → localStorage (30-day session)
            .then(async () => {
                if (cancelled) return;
                try {
                    const savedProfile = await getProfile();
                    if (!cancelled && savedProfile) {
                        saveUserProfile({
                            name: savedProfile.name,
                            handle: savedProfile.handle || "",
                            bio: savedProfile.bio || "",
                            picture: savedProfile.picture || "",
                        });
                    }
                } catch {
                    // Best-effort profile sync; Header also hydrates profile after redirect.
                }
                if (!cancelled) {
                    // Successful exchange: JWT saved by exchangeOAuthCode; navigate to home.
                    window.location.hash = "#home";
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    // Exchange failed: surface error message; user can retry via "Back to sign in".
                    setIsSessionConflict(err?.status === 409);
                    setError(err.message || "Could not complete OAuth sign-in. Please try again.");
                }
            });
        return () => {
            cancelled = true; // Prevent state updates if component unmounts before promise settles.
        };
    }, [code, oauthError]);

    return (
        // Bare centred card (max-w-md) matching Login/Signup chrome-less layout; no Menu/Header/Footer.
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 text-left shadow-[var(--shadow)]">
            {/* KARDEX identity row — replaces the legacy course-code badge so the
                auth flow shows the same product branding everywhere (Login/Signup,
                Menu sidebar footer). Links to #login while unauthenticated. */}
            <a
                href={getSession()?.token ? "#home" : "#login"}
                className="flex w-fit items-center gap-2 rounded px-1 py-1 transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
                <img
                    src={effectiveTheme === "vice" ? kardexViceLogo : kardexLogo}
                    alt=""
                    className="h-6 w-6 shrink-0 rounded-sm object-cover"
                />
                <span className="text-sm font-semibold tracking-wide text-[var(--text-h)]">KARDEX</span>
            </a>

            {error ? (
                // Error state: red alert (role="alert" for immediate AT announcement) + retry link to #login.
                <>
                    <h1 className="!m-0 !text-xl !font-semibold text-[var(--text-h)]">
                        {isSessionConflict ? "Account active in another browser" : "Sign-in failed"}
                    </h1>
                    <p
                        role="alert"
                        className="rounded-sm border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--text-h)]"
                    >
                        {error}
                    </p>
                    {isSessionConflict ? (
                        <div className="flex flex-col gap-2">
                            <a
                                href="#login?switch=1"
                                className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] no-underline transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Sign in with a different account
                            </a>
                            <a
                                href="#signup"
                                className="inline-flex min-h-10 items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--text-h)] no-underline transition-colors hover:bg-[var(--social-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                            >
                                Create new account
                            </a>
                        </div>
                    ) : (
                        <a
                            href="#login"
                            className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] no-underline transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                        >
                            Back to sign in
                        </a>
                    )}
                </>
            ) : (
                // Pending state: "Completing sign-in…" with polite live region for status announcement.
                <>
                    <h1 className="!m-0 !text-xl !font-semibold text-[var(--text-h)]">Completing sign-in…</h1>
                    <p role="status" aria-live="polite" className="text-sm text-[var(--text)]">
                        Verifying your OAuth session and opening your workspace…
                    </p>
                </>
            )}
        </div>
    );
}

export default OAuthCallback;
