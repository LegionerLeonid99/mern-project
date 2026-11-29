import { resolveEffectiveTheme, usePreferences } from "../utils/preferences";
import { VicePagerControl } from "./ViceModeEffects";

// Utility footer: Attio-style hairline + secondary surface (var(--code-bg)).
// Navigation lives exclusively in Menu.jsx; footer stays minimal at the bottom.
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

const REPO_URL = "https://git.cardiff.ac.uk/c23120649/cm6311-group-10";

const linkClass =
    "flex min-h-9 items-center gap-1.5 rounded-sm px-2 py-1.5 text-[13px] font-[450] text-[var(--text)] transition-colors hover:bg-[var(--accent-bg)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

function Footer() {
    const [prefs] = usePreferences();
    const isViceMode = resolveEffectiveTheme(prefs.theme) === "vice";
    const backToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

    return (
        <footer className="kardex-shell-footer shrink-0 border-t border-[var(--border)] bg-[var(--code-bg)] text-left">
            {/* Refined for mobile: a single compact row (stacked rows took ~3 lines).
                Action labels collapse to icon-only buttons below sm; the links/buttons
                keep min-h-9 (>=36px) tap targets and aria-labels for icon-only mode. */}
            <div className="flex items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6 sm:py-3 md:px-8">
                <div className="flex items-center gap-2.5">
                    <p className="text-[13px] tabular-nums text-[var(--text)]">
                        © 2026 KARDEX
                    </p>
                    {isViceMode && (
                        <span className="hidden rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase text-[var(--accent-bright)] sm:inline-block">
                            LEONIDA // VICE MODE
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1">
                    {isViceMode && <VicePagerControl />}

                    <a
                        className={linkClass}
                        href={REPO_URL}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open project repository (opens in a new tab)"
                    >
                        <svg {...iconProps} aria-hidden="true"><circle cx="5" cy="6" r="3" /><circle cx="5" cy="18" r="3" /><circle cx="19" cy="8" r="3" /><path d="M5 9v6" /><path d="M19 11a6 6 0 0 1-6 6h-2" /></svg>
                        <span className="hidden sm:inline">Repository</span>
                    </a>

                    <button
                        type="button"
                        onClick={backToTop}
                        className={linkClass}
                        aria-label="Back to top of the page"
                    >
                        <svg {...iconProps} aria-hidden="true"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
                        <span className="hidden sm:inline">Top</span>
                    </button>
                </div>
            </div>
        </footer>
    );
}

export default Footer;
