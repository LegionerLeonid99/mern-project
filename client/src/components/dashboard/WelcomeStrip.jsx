import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * Renders the dashboard's greeting strip: a small uppercase eyebrow label,
 * the "{greeting}, {userName}" heading, and a one-line status summary
 * underneath it. Accepts an optional `children` node (e.g. the
 * invitations pill) rendered in the top-right slot alongside the greeting.
 *
 * `greeting` defaults to "Welcome back" for returning users; MainContent
 * passes "Welcome" instead for a first-time user (no projects yet), since
 * "Welcome back" doesn't make sense on someone's first visit.
 *
 * Styling is written as inline style objects rather than Tailwind classes
 * because several values here (11.5px, 0.6px letter-spacing, the clamp()
 * horizontal padding) don't map cleanly onto Tailwind's default scale.
 */
export default function WelcomeStrip({ userName, statusLine, children, greeting = 'Welcome back' }) {
  return (
    <div style={{ padding: '40px clamp(20px, 4vw, 56px) 32px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
      <div>
        <p style={{ margin: '0 0 6px', fontSize: 11.5, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: DASHBOARD_COLORS.accentGreen }}>
          User dashboard
        </p>
        <h1 style={{ margin: 0, fontSize: 'clamp(24px, 5vw, 34px)', fontWeight: 500, letterSpacing: -0.3, color: DASHBOARD_COLORS.textPrimary }}>
          {greeting}, {userName}
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: DASHBOARD_COLORS.textMuted }}>{statusLine}</p>
      </div>
      {children}
    </div>
  );
}