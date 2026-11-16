import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * A single row in the "For you" feed — covers the "Task Row Context"
 * user story (MVP). Kept as its own component (rather than inlined in
 * ForYouSection) because the same row shape is reused across all three
 * tabs, just with different data.
 */
export default function TaskRow({ icon, title, subtitle, timestamp, avatarInitials }) {
  return (
    <div className="flex items-center gap-3 border-b border-gray-100 py-3 last:border-b-0">
      <div
        className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md text-base"
        style={{ backgroundColor: '#E9F5EE' }}
        aria-hidden="true"
      >
        {icon}
      </div>

      <div className="flex-1">
        <p className="text-sm font-medium" style={{ color: DASHBOARD_COLORS.textPrimary }}>
          {title}
        </p>
        <p className="text-xs" style={{ color: DASHBOARD_COLORS.textMuted }}>
          {subtitle}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs" style={{ color: DASHBOARD_COLORS.textMuted }}>
          {timestamp}
        </span>
        <div
          className="flex h-[28px] w-[28px] items-center justify-center rounded-full text-xs font-medium text-white"
          style={{ backgroundColor: DASHBOARD_COLORS.accentGreen }}
          // Two-letter initials stand in for a real avatar image, which
          // doesn't exist yet — there's no user/profile-photo data from
          // the backend to pull from at this stage.
          title={avatarInitials}
        >
          {avatarInitials}
        </div>
      </div>
    </div>
  );
}