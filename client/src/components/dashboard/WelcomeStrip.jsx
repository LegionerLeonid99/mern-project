import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * Greeting strip at the top of the dashboard — covers the "Welcome"
 * user story (MVP).
 *
 * The "New task" button only renders here and reports clicks upward via
 * onNewTaskClick; it doesn't open the slide-over panel itself. That panel
 * (with the project picker) is its own separate "New Task" user story,
 * so wiring it up happens there rather than inside this component.
 */
export default function WelcomeStrip({ userName, statusLine, onNewTaskClick }) {
  return (
    <div className="flex items-center justify-between px-6 py-4">
      <div>
        <p className="text-sm font-medium" style={{ color: DASHBOARD_COLORS.accentGreen }}>
          User dashboard
        </p>
        <h1 className="text-2xl font-medium" style={{ color: DASHBOARD_COLORS.textPrimary }}>
          Welcome back, {userName}
        </h1>
        <p className="text-sm" style={{ color: DASHBOARD_COLORS.textMuted }}>
          {statusLine}
        </p>
      </div>

      <button
        type="button"
        onClick={onNewTaskClick}
        className="flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white"
        style={{ backgroundColor: DASHBOARD_COLORS.accentGreen }}
      >
        {/* Plus icon drawn inline rather than pulled in as a separate
            icon library — keeps this component dependency-free */}
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path d="M7 1v12M1 7h12" stroke="white" strokeWidth="2" strokeLinecap="round" />
        </svg>
        New task
      </button>
    </div>
  );
}