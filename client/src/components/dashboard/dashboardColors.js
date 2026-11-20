/**
 * Shared colour tokens for the dashboard, taken directly from the
 * MongoDB Atlas inspired palette in the Main.dc.html wireframe.
 * Centralised here so a palette change (e.g. dark mode later) only has
 * to happen in one place, instead of hunting through every component
 * for hex strings.
 *
 * Structural tokens (text, borders, the brand accent) point at the
 * same CSS custom properties index.css already defines for light vs
 * dark mode (the MongoDB Atlas theme — see AGENTS.md), so every
 * dashboard component built on these tokens follows the theme
 * automatically instead of staying stuck on light-mode hex values.
 * Only the fixed multi-colour accents used on the always-dark
 * gradient cards (Project progress, AI context) stay as literal hex —
 * those cards don't change background between themes, so their inner
 * colours don't need to either.
 */
export const DASHBOARD_COLORS = {
  textPrimary: 'var(--text-h)', // main headings, titles, task titles
  textMuted: 'var(--text)',     // secondary text, inactive tab labels
  textFaint: 'var(--text)',     // subtitles, timestamps, placeholder copy
  // AI context panel's own palette (heading, text, label, track, link, gradient)
  // now lives in index.css as --ai-ctx-* custom properties, since that card is
  // the one place on the dashboard that needs an actual light/dark swap rather
  // than a single fixed-always-dark look — see AIContextPanel.jsx.
  accentGreen: 'var(--accent)', // primary brand green — icons, borders, active states
  accentGreenBright: '#00ED64', // brighter green used only for the Project Alpha progress bar (fixed, card bg never changes)
  accentBlue: '#5B8DEF',        // Portfolio Site progress bar (fixed, card bg never changes)
  accentBluePurpleMention: '#334FD7', // mentions/comments icon colour
  accentPurple: '#A78BFA',      // CM6311 Group progress bar (fixed, card bg never changes)
  accentAmber: '#F5A623',       // a 4th project progress bar, distinct from the other three (fixed, card bg never changes)
  accentRed: '#C0152F',         // overdue due-date text only (see TaskRow) — kept as a clearly "danger" red in both themes
  border: 'var(--border)',      // card borders
  rowBorder: 'var(--border)',   // thin divider between task rows
  neutralIconBg: 'var(--code-bg)', // icon chip background for "non-urgent" rows
};