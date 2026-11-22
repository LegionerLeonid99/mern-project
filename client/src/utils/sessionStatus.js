// Session-mode copy for the account menu (kept pure so it is unit-testable).
// `remembered` mirrors where api/auth.js stored g10.session: localStorage when
// "Remember for 30 days" was ticked (30-day JWT TTL), sessionStorage otherwise.

export function describeSessionMode({ signedIn, remembered }) {
    if (!signedIn) return null;
    // Minimal copy - the menu row is narrow; the parenthetical explained itself poorly (user report).
    return remembered ? "Signed in for 30 days" : "This browser session only";
}
