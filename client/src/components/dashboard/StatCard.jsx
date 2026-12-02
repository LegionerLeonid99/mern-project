import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * A single summary metric on the dashboard (e.g. "My tasks: 5").
 *
 * All four stat cards use the same green icon-chip and pill styling in
 * the wireframe — including the "Overdue" card's warning icon and
 * "Needs attention" pill. Only the Overdue number itself is passed a
 * different valueColor (still green, not red — the team decided red
 * reads as more alarming than a single overdue task warrants at this
 * stage), so this component doesn't need separate colour props for the
 * icon/pill; they're baked in here and shared across every card.
 *
 * Rendered as a <button> when it has no real destination yet (same
 * accessibility reason as InvitationsBar — no dead href="#"), or as a
 * genuine <a href> when `href` is passed (e.g. "My tasks" linking to
 * the Work items page).
 *
 * `pillLabel` is optional: pass an empty string/falsy value to hide the
 * pill entirely when a card has nothing useful to say beyond its value.
 */
export default function StatCard({ icon, label, value, valueColor = DASHBOARD_COLORS.textPrimary, subtitle, pillLabel, ariaLabel, href, onClick }) {
  const Tag = href ? 'a' : 'button';
  const interactiveProps = href ? { href, onClick } : { type: 'button', onClick };

  return (
    <Tag
      {...interactiveProps}
      aria-label={ariaLabel}
      className="kardex-card-lift"
      style={{ display: 'block', width: '100%', minWidth: 0, textAlign: 'left', background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 9, padding: '10px 12px', cursor: 'pointer' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          {icon}
        </span>
        {/* Hide the pill rather than render it empty — an empty chip with
            background/padding would still show as a stray green dot. */}
        {pillLabel && (
          <span className="hidden sm:inline" style={{ fontSize: 9, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen, background: 'var(--accent-bg)', borderRadius: 5, padding: '2px 6px', whiteSpace: 'nowrap' }}>
            {pillLabel}
          </span>
        )}
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 10.5, fontWeight: 600, color: DASHBOARD_COLORS.textMuted }}>{label}</p>
      <p style={{ margin: '1px 0 0', fontSize: 20, fontWeight: 700, color: valueColor, lineHeight: 1.2 }}>{value}</p>
      <p className="hidden sm:block" style={{ margin: '3px 0 0', fontSize: 10, color: DASHBOARD_COLORS.textFaint }}>{subtitle}</p>
    </Tag>
  );
}