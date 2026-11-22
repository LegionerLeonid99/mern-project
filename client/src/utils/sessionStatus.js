// Session-mode copy for the account menu (kept pure so it is unit-testable).
// `remembered` mirrors where api/auth.js stored g10.session: localStorage when
// "Remember for 30 days" was ticked (30-day JWT TTL), sessionStorage otherwise.

export function describeSessionMode({ signedIn, remembered }) {
    if (!signedIn) return null;
    return remembered
        ? "Signed in for 30 days (stays signed in after closing this browser)"
        : "Signed in for this browser session only (ends when this tab closes)";
}
