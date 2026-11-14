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
    const backToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

    return (
        <footer className="shrink-0 border-t border-[var(--border)] bg-[var(--code-bg)] text-left">
            <div className="flex flex-col gap-3 px-6 py-3 md:flex-row md:items-center md:justify-between md:px-8">
                <p className="text-[13px] tabular-nums text-[var(--text)]">
                    © 2026 CM6311 — Group 10
                </p>

                <div className="flex flex-wrap items-center gap-1">
                    <a
                        className={linkClass}
                        href={REPO_URL}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open project repository (opens in a new tab)"
                    >
                        <svg {...iconProps} aria-hidden="true"><circle cx="5" cy="6" r="3" /><circle cx="5" cy="18" r="3" /><circle cx="19" cy="8" r="3" /><path d="M5 9v6" /><path d="M19 11a6 6 0 0 1-6 6h-2" /></svg>
                        Repository
                    </a>

                    <button
                        type="button"
                        onClick={backToTop}
                        className={linkClass}
                        aria-label="Back to top of the page"
                    >
                        <svg {...iconProps} aria-hidden="true"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
                        Top
                    </button>
                </div>
            </div>
        </footer>
    );
}

export default Footer;
