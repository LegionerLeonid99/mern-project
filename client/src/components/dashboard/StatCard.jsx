/**
 * One summary metric on the dashboard (e.g. "My tasks: 5").
 *
 * Every card shares the same green icon chip and pill; only the value colour varies
 * (valueColor). It renders as an <a href> when `href` is given and as a <button>
 * otherwise (no dead href="#"). `pillLabel` is optional and the pill is omitted when
 * it is empty. The pill and caption are hidden below sm to keep phone cards compact.
 */
export default function StatCard({ icon, label, value, valueColor = 'var(--text-h)', subtitle, pillLabel, ariaLabel, href, onClick }) {
  const Tag = href ? 'a' : 'button';
  const interactiveProps = href ? { href, onClick } : { type: 'button', onClick };

  return (
    <Tag
      {...interactiveProps}
      aria-label={ariaLabel}
      className="kardex-card-lift block w-full min-w-0 cursor-pointer rounded-[9px] border border-[var(--border)] border-t-[3px] border-t-[var(--accent)] bg-[var(--bg)] px-3 py-2.5 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex size-6 flex-none items-center justify-center rounded-md bg-[var(--accent-bg)]">
          {icon}
        </span>
        {/* Omit the pill rather than render an empty chip. */}
        {pillLabel && (
          <span className="hidden whitespace-nowrap rounded-[5px] bg-[var(--accent-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent)] sm:inline">
            {pillLabel}
          </span>
        )}
      </div>
      <p className="m-0 mt-2 text-[10.5px] font-semibold text-[var(--text)]">{label}</p>
      {/* valueColor is data-driven (e.g. red for Overdue), so it stays inline. */}
      <p className="m-0 mt-px text-xl leading-[1.2] font-bold" style={{ color: valueColor }}>{value}</p>
      <p className="m-0 mt-[3px] hidden text-[10px] text-[var(--text)] sm:block">{subtitle}</p>
    </Tag>
  );
}