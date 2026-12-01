import kardexLogo from "../assets/kardex-logo.png";
import kardexViceLogo from "../assets/kardex-alt-mark.jpg";
import { resolveEffectiveTheme, usePreferences } from "../utils/preferences";

/**
 * Full-viewport loading overlay shown while swapping between saved user accounts.
 * Uses MongoDB Atlas theme tokens and respects reduced-motion preferences via CSS.
 */
function UserSwitchOverlay({ targetName }) {
    const [prefs] = usePreferences();
    const effectiveTheme = resolveEffectiveTheme(prefs.theme);
    const label = targetName ? `Switching to ${targetName}…` : "Switching account…";

    return (
        <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="kardex-switch-overlay fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/90 p-4 backdrop-blur-sm"
        >
            <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--code-bg)] px-6 py-7 text-center shadow-[var(--shadow)]">
                <div className="relative flex h-12 w-12 items-center justify-center">
                    <span
                        aria-hidden="true"
                        className="absolute inset-0 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]"
                    />
                    <img
                        src={effectiveTheme === "vice" ? kardexViceLogo : kardexLogo}
                        alt=""
                        className="h-7 w-7 rounded-sm object-cover"
                    />
                </div>

                <div className="space-y-1">
                    <p className="text-sm font-semibold text-[var(--text-h)]">{label}</p>
                    <p className="text-xs text-[var(--text)]">
                        Loading your workspace and projects
                    </p>
                </div>

                <div
                    aria-hidden="true"
                    className="h-1 w-full overflow-hidden rounded-full bg-[var(--accent-bg)]"
                >
                    <div className="kardex-switch-progress h-full w-1/2 rounded-full bg-[var(--accent)]" />
                </div>
            </div>
        </div>
    );
}

export default UserSwitchOverlay;
