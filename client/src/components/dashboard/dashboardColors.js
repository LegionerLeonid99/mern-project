/**
 * Colour tokens shared by the dashboard. Structural tokens (text, borders, accent) map
 * to the CSS variables in index.css, so they follow the light, dark and Vice themes
 * automatically. Only the accents on the always-dark gradient cards (Project
 * progress) are literal hex values, since those cards do not change with the theme.
 */
export const DASHBOARD_COLORS = {
  textPrimary: 'var(--text-h)', // main headings, titles, task titles
  textMuted: 'var(--text)',     // secondary text, inactive tab labels
  textFaint: 'var(--text)',     // subtitles, timestamps, placeholder copy
  // The AI prompts panel's palette lives in index.css as --ai-ctx-* (it swaps between
    // light and dark).
  accentGreen: 'var(--accent)', // primary brand green — icons, borders, active states
  accentGreenBright: 'var(--accent-bright)', // brighter accent used for the first project progress bar
  accentBlue: '#5B8DEF',        // Portfolio Site progress bar (fixed, card bg never changes)
  accentBluePurpleMention: 'light-dark(#334FD7, #8BB4FF)', // mentions/comments icon colour
  accentPurple: '#A78BFA',      // CM6311 Group progress bar (fixed, card bg never changes)
  accentAmber: '#F5A623',       // a 4th project progress bar, distinct from the other three (fixed, card bg never changes)
  accentRed: 'var(--danger)',   // overdue due-date text only (see TaskRow) — themed across light, dark, and Vice Mode
  border: 'var(--border)',      // card borders
  rowBorder: 'var(--border)',   // thin divider between task rows
  neutralIconBg: 'var(--code-bg)', // icon chip background for "non-urgent" rows
};