import { useEffect, useState } from "react";
import { exchangeOAuthCode } from "../api/auth";

function readParamsFromHash() {
    const query = window.location.hash.split("?")[1] || "";
    const params = new URLSearchParams(query);
    return {
        code: params.get("code") || "",
        oauthError: params.get("oauthError") || "",
    };
}

function OAuthCallback() {
    const [{ code, oauthError }] = useState(readParamsFromHash);
    const [error, setError] = useState(() => {
        if (oauthError) return oauthError;
        if (!code) return "Missing OAuth sign-in code. Please try signing in again.";
        return "";
    });

    useEffect(() => {
        if (!code || oauthError) return undefined;
        let cancelled = false;
        exchangeOAuthCode(code, true)
            .then(() => {
                if (!cancelled) {
                    window.location.hash = "#home";
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Could not complete OAuth sign-in. Please try again.");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [code, oauthError]);

    return (
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-6 text-left shadow-[var(--shadow)]">
            <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-[var(--accent)] text-xs font-bold text-[var(--code-bg)]">
                    G10
                </span>
                <span className="text-sm font-semibold tracking-wide text-[var(--text-h)]">CM6311</span>
            </div>

            {error ? (
                <>
                    <h1 className="!m-0 !text-xl !font-semibold text-[var(--text-h)]">Sign-in failed</h1>
                    <p
                        role="alert"
                        className="rounded-sm border border-[#b42318]/40 bg-[#b42318]/10 px-3 py-2 text-sm text-[var(--text-h)]"
                    >
                        {error}
                    </p>
                    <a
                        href="#login"
                        className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--code-bg)] no-underline transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                        Back to sign in
                    </a>
                </>
            ) : (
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
