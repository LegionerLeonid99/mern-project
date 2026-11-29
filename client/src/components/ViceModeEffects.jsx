import { useEffect, useId, useRef, useState } from "react";
import { resolveEffectiveTheme, usePreferences } from "../utils/preferences";

const PAGER_DISPATCHES = [
    "ALL UNITS: Keep your Kanban columns moving before sunset.",
    "MALIBU CLUB VIP: Leonida Nightlife Pass verified for this terminal.",
    "OCEAN BEACH: Neon coral borders engaged across all workspace views.",
    "STARFISH ISLAND: Press N anytime to dispatch a fresh sprint task.",
    "LEONIDA DISPATCH: Toggle themes anytime in Preferences > Color Mode.",
];

const WANTED_STATUS_LABELS = [
    "CLEAR — CRUISING OCEAN DRIVE",
    "1 STAR — MINOR SPRINT HEAT",
    "2 STARS — BACKLOG PURSUIT",
    "3 STARS — REVIEW CHOPPERS INBOUND",
    "4 STARS — DEADLINE ROADBLOCKS",
    "5 STARS — FULL LEONIDA LOCKDOWN",
];

function playCheatChime() {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];

        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, now + idx * 0.065);

            gain.gain.setValueAtTime(0.0001, now + idx * 0.065);
            gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.065 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.24);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.065);
            osc.stop(now + idx * 0.065 + 0.26);
        });

        window.setTimeout(() => {
            ctx.close().catch(() => {});
        }, 700);
    } catch {
        // Ignore browser audio autoplay restrictions
    }
}

/**
 * Global Vice Mode overlay, "CHEAT ACTIVATED" top-left HUD banner,
 * and interactive Vice City Pager / Wanted Level widget.
 */
function ViceModeEffects() {
    const [prefs] = usePreferences();
    const effectiveTheme = resolveEffectiveTheme(prefs.theme);
    const isViceActive = effectiveTheme === "vice";

    const [banner, setBanner] = useState(null);
    const [pagerOpen, setPagerOpen] = useState(false);
    const [wantedLevel, setWantedLevel] = useState(3);
    const [dispatchIdx, setDispatchIdx] = useState(0);

    const triggerRef = useRef(null);
    const pagerId = useId();

    useEffect(() => {
        let timerId = null;

        const onCheatActivated = (event) => {
            const detail = event?.detail || {};
            const rewardTitle =
                detail.reward?.rewardTitle || "Leonida VIP Nightlife Pass";

            if (!prefs.reduceMotion) {
                playCheatChime();
            }

            setBanner({
                id: Date.now(),
                title: "CHEAT ACTIVATED",
                subtitle: `${rewardTitle} • Vice Mode engaged`,
            });

            if (timerId) window.clearTimeout(timerId);
            timerId = window.setTimeout(() => {
                setBanner(null);
            }, 5500);
        };

        window.addEventListener("vice:cheat-activated", onCheatActivated);
        return () => {
            if (timerId) window.clearTimeout(timerId);
            window.removeEventListener("vice:cheat-activated", onCheatActivated);
        };
    }, [prefs.reduceMotion]);

    useEffect(() => {
        if (!pagerOpen) return;
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                setPagerOpen(false);
                requestAnimationFrame(() => triggerRef.current?.focus());
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [pagerOpen]);

    const currentMessage =
        wantedLevel === 0
            ? WANTED_STATUS_LABELS[0]
            : `${WANTED_STATUS_LABELS[wantedLevel]} — ${PAGER_DISPATCHES[dispatchIdx]}`;

    return (
        <>
            {banner && (
                <div
                    key={banner.id}
                    role="status"
                    aria-live="polite"
                    className="vice-hud-banner fixed top-4 left-4 z-[60] flex max-w-sm items-start gap-3 rounded-lg border-2 border-sunset-coral bg-twilight-950/95 px-4 py-3 text-cream shadow-[0_0_28px_rgba(204,70,160,0.48)]"
                >
                    <div className="min-w-0 flex-1">
                        <p className="gta-wordmark text-base leading-tight">
                            {banner.title}
                        </p>
                        <p className="mt-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-sunset-amber">
                            {banner.subtitle}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setBanner(null)}
                        aria-label="Dismiss cheat activated notification"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-cream/80 transition-colors hover:bg-white/10 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sunset-tangerine"
                    >
                        ×
                    </button>
                </div>
            )}

            {isViceActive && (
                <>
                    {/* Subtle film grain + palm silhouette vignette overlay */}
                    <div
                        aria-hidden="true"
                        className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
                    >
                        <div className="vice-film-grain absolute inset-0" />
                        <div className="vice-palm-vignette absolute inset-0" />

                        <svg
                            viewBox="0 0 220 260"
                            className="absolute -bottom-2 -left-4 h-44 w-36 text-[#060612] opacity-30 sm:h-56 sm:w-48"
                            fill="currentColor"
                        >
                            <path d="M58 260c8-56 14-106 8-144-24 6-46 18-62 35 12-26 34-44 58-51-24-11-48-13-68-7 21-15 47-18 71-6-10-22-28-39-50-48 26 2 47 16 59 38 7-26 24-48 48-61-18 22-29 44-32 67 24-15 52-20 79-14-27 6-52 17-71 34 24 4 46 17 62 36-21-12-43-19-66-17 10 42 4 94-4 138H58z" />
                        </svg>

                        <svg
                            viewBox="0 0 220 260"
                            className="absolute -right-4 -bottom-2 h-44 w-36 -scale-x-100 text-[#060612] opacity-30 sm:h-56 sm:w-48"
                            fill="currentColor"
                        >
                            <path d="M58 260c8-56 14-106 8-144-24 6-46 18-62 35 12-26 34-44 58-51-24-11-48-13-68-7 21-15 47-18 71-6-10-22-28-39-50-48 26 2 47 16 59 38 7-26 24-48 48-61-18 22-29 44-32 67 24-15 52-20 79-14-27 6-52 17-71 34 24 4 46 17 62 36-21-12-43-19-66-17 10 42 4 94-4 138H58z" />
                        </svg>
                    </div>

                    {/* Compact Interactive Vice City Pager & Wanted Level HUD */}
                    <div className="fixed right-4 bottom-14 z-40 flex flex-col items-end gap-2">
                        {pagerOpen && (
                            <section
                                id={pagerId}
                                role="region"
                                aria-label="Vice City Pager and Wanted Level"
                                className="kardex-popover-in w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-sunset-coral/65 bg-twilight-950/95 text-cream shadow-[0_14px_36px_rgba(5,4,14,0.85),0_0_24px_rgba(204,70,160,0.32)] backdrop-blur-md"
                            >
                                <div className="leonida-sunset-gradient h-1.5 w-full" aria-hidden="true" />
                                <div className="space-y-3 p-3.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <p className="gta-wordmark text-sm leading-none">
                                                VICE PAGER
                                            </p>
                                            <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-sunset-amber">
                                                {prefs.viceReward?.rewardTitle || "Leonida VIP Nightlife Pass"}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPagerOpen(false);
                                                requestAnimationFrame(() => triggerRef.current?.focus());
                                            }}
                                            aria-label="Close Vice City Pager"
                                            className="flex h-7 w-7 items-center justify-center rounded text-cream/80 hover:bg-white/10 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sunset-tangerine"
                                        >
                                            ×
                                        </button>
                                    </div>

                                    <div className="rounded-lg border border-sunset-orchid/50 bg-twilight-900/90 p-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-cream/75">
                                                Wanted Level
                                            </span>
                                            <div className="flex items-center gap-0.5" role="group" aria-label="Set wanted level stars">
                                                {[1, 2, 3, 4, 5].map((star) => {
                                                    const lit = star <= wantedLevel;
                                                    return (
                                                        <button
                                                            key={star}
                                                            type="button"
                                                            onClick={() =>
                                                                setWantedLevel((prev) => (prev === star ? star - 1 : star))
                                                            }
                                                            aria-label={`Set wanted level to ${star} ${star === 1 ? "star" : "stars"}`}
                                                            aria-pressed={lit}
                                                            className={`flex h-6 w-6 items-center justify-center rounded text-sm transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-sunset-tangerine ${
                                                                lit
                                                                    ? "text-sunset-amber drop-shadow-[0_0_6px_rgba(255,169,72,0.8)]"
                                                                    : "text-cream/25"
                                                            }`}
                                                        >
                                                            ★
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <p className="mt-2 rounded border border-white/10 bg-[#090A16] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-sunset-tangerine">
                                            {currentMessage}
                                        </p>
                                    </div>

                                    <div className="flex items-center justify-between gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setWantedLevel((prev) => (prev < 5 ? prev + 1 : 5));
                                                setDispatchIdx((i) => (i + 1) % PAGER_DISPATCHES.length);
                                            }}
                                            className="min-h-8 flex-1 rounded-md border border-sunset-coral/60 bg-sunset-flamingo/20 px-2.5 text-[11px] font-bold uppercase tracking-wide text-cream transition-colors hover:bg-sunset-flamingo/35 focus-visible:outline-2 focus-visible:outline-sunset-tangerine"
                                        >
                                            Ping Pager
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setWantedLevel(0)}
                                            className="min-h-8 rounded-md border border-white/20 bg-twilight-900 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-cream/85 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sunset-tangerine"
                                        >
                                            Lay Low
                                        </button>
                                    </div>
                                </div>
                            </section>
                        )}

                        <button
                            ref={triggerRef}
                            type="button"
                            aria-expanded={pagerOpen}
                            aria-controls={pagerOpen ? pagerId : undefined}
                            aria-label="Toggle Vice City Pager and Wanted Level"
                            onClick={() => setPagerOpen((prev) => !prev)}
                            className="flex min-h-9 items-center gap-2 rounded-full border border-sunset-coral/75 bg-twilight-950/95 px-3 py-1.5 text-xs font-bold text-cream shadow-[0_6px_20px_rgba(5,4,14,0.75),0_0_16px_rgba(204,70,160,0.3)] transition-colors hover:border-sunset-amber focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sunset-tangerine"
                        >
                            <span aria-hidden="true" className="flex items-center gap-0.5 text-[11px]">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <span
                                        key={star}
                                        className={star <= wantedLevel ? "text-sunset-amber" : "text-cream/25"}
                                    >
                                        ★
                                    </span>
                                ))}
                            </span>
                            <span className="font-mono text-[10px] tracking-widest uppercase text-sunset-tangerine">
                                PAGER
                            </span>
                        </button>
                    </div>
                </>
            )}
        </>
    );
}

export default ViceModeEffects;
