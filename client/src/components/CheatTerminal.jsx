import { useId, useState } from "react";
import { getCodeSessionId, redeemCheatCode } from "../api/codes";
import { formatDateTime } from "../utils/formatDate";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

/**
 * Secret Code / Cheat Terminal embedded inside Preferences.jsx (#preferences).
 * Renders a sleek twilight terminal input with live uppercase formatting, blinking caret,
 * neon coral focus ring, slanted REDEEM action button, invalid-code shake feedback,
 * and the unlocked Leonida VIP Nightlife Pass card once "GTA" has been redeemed.
 */
function CheatTerminal({ prefs, onUnlocked, onSelectTheme }) {
    const [codeInput, setCodeInput] = useState("");
    const [focused, setFocused] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [shakeNonce, setShakeNonce] = useState(0);

    const headingId = useId();
    const inputId = useId();
    const errorId = useId();
    const hintId = useId();

    const isUnlocked = Boolean(prefs.viceUnlocked);
    const isViceActive = prefs.theme === "vice";
    const reward = prefs.viceReward;
    const hasInput = codeInput.trim().length > 0;
    const isGtaPreview = codeInput.trim().toUpperCase() === "GTA";

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (submitting) return;

        const normalized = codeInput.trim().toUpperCase();
        if (!normalized) {
            setErrorMsg("INVALID CHEAT CODE");
            setShakeNonce((n) => n + 1);
            return;
        }

        setSubmitting(true);
        setErrorMsg("");

        try {
            const result = await redeemCheatCode(normalized, getCodeSessionId());
            if (!result.ok) {
                setErrorMsg(result.error || "INVALID CHEAT CODE");
                setShakeNonce((n) => n + 1);
                return;
            }
            setCodeInput("");
            onUnlocked?.(result);
        } catch {
            setErrorMsg("TERMINAL OFFLINE — COULD NOT VERIFY CODE");
            setShakeNonce((n) => n + 1);
        } finally {
            setSubmitting(false);
        }
    };

    const statusLabel = submitting
        ? "VERIFYING..."
        : isUnlocked
          ? "VICE MODE UNLOCKED"
          : hasInput
            ? "READY TO TRANSMIT"
            : "AWAITING INPUT";

    return (
        <section
            aria-labelledby={headingId}
            className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-5 sm:p-6"
        >
            <div className="mb-5 border-b border-[var(--border)] pb-4">
                <h2
                    id={headingId}
                    className="!m-0 !text-base !font-semibold text-[var(--text-h)]"
                >
                    Secret Code / Cheat Terminal
                </h2>
                <p className="mt-1 text-xs text-[var(--text)]">
                    Enter an authorized promo or cheat code to unlock hidden workspace rewards.
                </p>
            </div>

            <div
                className={`overflow-hidden rounded-xl border bg-twilight-950 p-4 text-cream shadow-lg transition-colors sm:p-5 ${
                    isUnlocked
                        ? "border-sunset-coral/70 shadow-[0_0_24px_rgba(204,70,160,0.22)]"
                        : "border-sunset-dusk/45"
                }`}
            >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div className="flex items-center gap-2">
                        <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 rounded-full ${
                                errorMsg
                                    ? "bg-sunset-coral shadow-[0_0_8px_#F76685]"
                                    : isUnlocked
                                      ? "bg-sunset-amber shadow-[0_0_8px_#FFA948]"
                                      : "bg-sunset-dusk shadow-[0_0_8px_#4C5FCA]"
                            }`}
                        />
                        <span className="font-mono text-[11px] font-bold tracking-widest uppercase text-cream/85">
                            LEONIDA // CHEAT TERMINAL
                        </span>
                    </div>
                    <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase ${
                            isUnlocked
                                ? "border-sunset-amber/60 bg-sunset-amber/15 text-sunset-amber"
                                : isGtaPreview
                                  ? "border-sunset-coral/60 bg-sunset-coral/15 text-sunset-coral"
                                  : "border-white/15 bg-white/5 text-cream/75"
                        }`}
                    >
                        {statusLabel}
                    </span>
                </div>

                {!isUnlocked && (
                    <form onSubmit={handleSubmit} noValidate className="space-y-3">
                        <label
                            htmlFor={inputId}
                            className="block font-mono text-xs font-semibold tracking-wider uppercase text-cream/90"
                        >
                            Secret code
                        </label>

                        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                            <div
                                key={shakeNonce}
                                className={`flex min-h-11 flex-1 items-center gap-2 rounded-lg border bg-[#090A16] px-3.5 transition-all ${
                                    errorMsg
                                        ? "vice-shake border-sunset-coral ring-2 ring-sunset-coral/35"
                                        : "border-sunset-orchid/60 focus-within:border-sunset-coral focus-within:ring-2 focus-within:ring-sunset-coral/35"
                                }`}
                            >
                                <span
                                    aria-hidden="true"
                                    className="flex select-none items-center gap-1.5 font-mono text-sm font-bold text-sunset-coral"
                                >
                                    <span>&gt;</span>
                                    {!focused && !codeInput && (
                                        <span className="vice-terminal-caret pointer-events-none shrink-0" />
                                    )}
                                </span>
                                <div className="relative flex min-w-0 flex-1 items-center">
                                    <input
                                        id={inputId}
                                        type="text"
                                        value={codeInput}
                                        onFocus={() => setFocused(true)}
                                        onBlur={() => setFocused(false)}
                                        onChange={(e) => {
                                            setCodeInput(e.target.value.toUpperCase());
                                            if (errorMsg) setErrorMsg("");
                                        }}
                                        placeholder="ENTER CHEAT CODE"
                                        autoComplete="off"
                                        spellCheck={false}
                                        maxLength={32}
                                        disabled={submitting}
                                        aria-invalid={errorMsg ? "true" : undefined}
                                        aria-describedby={errorMsg ? `${hintId} ${errorId}` : hintId}
                                        className="w-full bg-transparent py-2 font-mono text-sm font-bold tracking-[0.22em] uppercase text-cream caret-sunset-coral placeholder:tracking-normal placeholder:font-normal placeholder:text-cream/65 focus:outline-none"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={submitting}
                                className={`no-press-scale inline-flex min-h-11 shrink-0 -skew-x-12 items-center justify-center rounded-md border border-sunset-amber/70 bg-gradient-to-r from-sunset-coral to-sunset-tangerine px-6 py-2 text-xs font-black tracking-widest uppercase text-twilight-950 shadow-[0_0_16px_rgba(247,102,133,0.35)] transition-all hover:brightness-110 active:scale-[0.975] disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
                            >
                                <span className="skew-x-12">
                                    {submitting ? "CHECKING..." : "REDEEM"}
                                </span>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p id={hintId} className="font-mono text-[11px] text-cream/70">
                                Inputs are validated case-insensitively and synced to your workspace session.
                            </p>
                            {isGtaPreview && !errorMsg && (
                                <span className="font-mono text-[11px] font-semibold text-sunset-amber">
                                    SIGNAL DETECTED — PRESS REDEEM
                                </span>
                            )}
                        </div>

                        {errorMsg && (
                            <p
                                id={errorId}
                                role="alert"
                                className="rounded-md border border-sunset-coral/60 bg-sunset-coral/15 px-3 py-2 font-mono text-xs font-bold tracking-wider uppercase text-sunset-coral"
                            >
                                {errorMsg}
                            </p>
                        )}
                    </form>
                )}

                {isUnlocked && (
                    <div className="mt-5 overflow-hidden rounded-lg border border-sunset-coral/50 bg-twilight-900">
                        <div className="leonida-sunset-gradient h-2 w-full" aria-hidden="true" />
                        <div className="space-y-3 p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <p className="gta-wordmark text-base leading-tight">
                                        LEONIDA VIP
                                    </p>
                                    <p className="mt-0.5 text-sm font-semibold text-cream">
                                        {reward?.rewardTitle || "Leonida VIP Nightlife Pass"}
                                    </p>
                                    {reward?.redeemedAt && (
                                        <p className="mt-0.5 font-mono text-[11px] text-cream/70">
                                            Redeemed:{" "}
                                            <time dateTime={reward.redeemedAt}>
                                                {formatDateTime(reward.redeemedAt)}
                                            </time>
                                        </p>
                                    )}
                                </div>

                                {isViceActive ? (
                                    <span className="rounded-md border border-sunset-amber/60 bg-sunset-amber/15 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider uppercase text-sunset-amber">
                                        Vice Mode Active
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onSelectTheme?.(
                                                "vice",
                                                "Color mode set to Leonida Sunset (Vice Mode).",
                                            )
                                        }
                                        className={`min-h-9 rounded-md border border-sunset-coral bg-sunset-tangerine px-3.5 py-1.5 text-xs font-bold tracking-wide uppercase text-twilight-950 transition-opacity hover:opacity-90 ${focusRing}`}
                                    >
                                        Activate Vice Mode
                                    </button>
                                )}
                            </div>

                            {Array.isArray(reward?.perks) && reward.perks.length > 0 && (
                                <ul className="m-0 grid list-none grid-cols-1 gap-1.5 border-t border-white/10 pt-3 p-0 sm:grid-cols-3">
                                    {reward.perks.map((perk) => (
                                        <li
                                            key={perk}
                                            className="flex items-center gap-2 rounded bg-twilight-950/75 px-2.5 py-1.5 text-xs text-cream/90"
                                        >
                                            <span
                                                aria-hidden="true"
                                                className="text-sunset-amber"
                                            >
                                                ★
                                            </span>
                                            <span>{perk}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

export default CheatTerminal;
