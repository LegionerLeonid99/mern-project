import { DASHBOARD_COLORS } from './dashboardColors';
import { PlusIcon } from './dashboardIcons';

/**
 * Greeting strip at the top of the dashboard — covers the "Welcome"
 * user story (MVP).
 *
 * The "New task" button only renders here and reports clicks upward via
 * onNewTaskClick; it doesn't open the slide-over panel itself. That
 * panel (with the project picker) is its own separate "New Task" user
 * story, so wiring it up happens there rather than inside this component.
 *
 * Styling is written as inline style objects, matching the wireframe's
 * own markup almost line-for-line, rather than translated into Tailwind
 * classes — several values here (11.5px, 0.6px letter-spacing, the
 * clamp() padding) don't map cleanly onto Tailwind's default scale, and
 * copying the exact values keeps this pixel-accurate to the wireframe.
 */
export default function WelcomeStrip({ userName, statusLine, onNewTaskClick }) {
  return (
    <div style={{ padding: '40px clamp(20px, 4vw, 56px) 32px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
      <div>
        <p style={{ margin: '0 0 6px', fontSize: 11.5, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: DASHBOARD_COLORS.accentGreen }}>
          User dashboard
        </p>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 500, letterSpacing: -0.3, color: DASHBOARD_COLORS.textPrimary }}>
          Welcome back, {userName}
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: DASHBOARD_COLORS.textMuted }}>{statusLine}</p>
      </div>
      <button
        type="button"
        aria-label="Create a new task"
        onClick={onNewTaskClick}
        style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, color: '#fff', background: DASHBOARD_COLORS.accentGreen, border: 'none', borderRadius: 8, padding: '11px 20px', cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' }}
      >
        <PlusIcon />
        New task
      </button>
    </div>
  );
}