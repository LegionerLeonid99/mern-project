/**
 * Shared colour tokens for the dashboard, pulled from the MongoDB Atlas
 * inspired palette the team agreed on. Centralised here so a palette
 * change (e.g. switching to dark mode) only has to happen in one place,
 * instead of hunting through every component for hex strings.
 */
export const DASHBOARD_COLORS = {
  textPrimary: '#001E2B',
  textMuted: '#5C6C75',
  accentGreen: '#00684A',
  // Used only for the project progress bars, to tell the three projects
  // apart at a glance — not meant to signal status (good/bad) like the
  // overdue colour choice above does.
  accentBlue: '#5B8DEF',
  accentPurple: '#A78BFA',
};