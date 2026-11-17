/**
 * Shared colour tokens for the dashboard, taken directly from the
 * MongoDB Atlas inspired palette in the Main.dc.html wireframe.
 * Centralised here so a palette change (e.g. dark mode later) only has
 * to happen in one place, instead of hunting through every component
 * for hex strings.
 */
export const DASHBOARD_COLORS = {
  textPrimary: '#001E2B',       // main headings, titles, task titles
  textMuted: '#5C6C75',         // secondary text, inactive tab labels
  textFaint: '#8a909c',         // subtitles, timestamps, placeholder copy
  accentGreen: '#00684A',       // primary brand green — icons, borders, active states
  accentGreenBright: '#00ED64', // brighter green used only for the Project Alpha progress bar
  accentBlue: '#5B8DEF',        // Portfolio Site progress bar
  accentBluePurpleMention: '#334FD7', // mentions/comments icon colour
  accentPurple: '#A78BFA',      // CM6311 Group progress bar
  accentRed: '#C0152F',         // overdue due-date text only (see TaskRow)
  border: '#E4E8EA',            // card borders
  rowBorder: '#F3F5F6',         // thin divider between task rows
  neutralIconBg: '#EFF2F3',     // icon chip background for "non-urgent" rows
};