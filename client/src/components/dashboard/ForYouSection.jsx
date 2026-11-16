import { useState } from 'react';
import TaskRow from './TaskRow';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "For You Feed" user story (MVP). Three tabs — Assigned to me,
 * Mentions, Recently updated — each showing a different slice of
 * tasks "Today".
 *
 * Tab state lives here (not in a parent, and not in Context) because
 * nothing outside this section needs to know which tab is active —
 * matches the team's decision to skip Context API since plain useState
 * already covers needs at this scale.
 *
 * Task data per tab is hardcoded for now; there's no backend route for
 * tasks yet (see AGENTS.md), so this will be replaced with real API
 * data once that exists.
 */
const TASKS_BY_TAB = {
  assigned: [
    { icon: '📝', title: 'Update onboarding checklist', subtitle: 'CM6311 Group', timestamp: '2h ago', avatarInitials: 'AK' },
    { icon: '🐛', title: 'Fix login validation bug', subtitle: 'Portfolio Site', timestamp: '4h ago', avatarInitials: 'JD' },
  ],
  mentions: [
    { icon: '💬', title: 'Mentioned you in a comment', subtitle: 'Project Alpha', timestamp: '1h ago', avatarInitials: 'SL' },
  ],
  updated: [
    { icon: '🔄', title: 'Moved task to "In review"', subtitle: 'CM6311 Group', timestamp: '30m ago', avatarInitials: 'AK' },
    { icon: '✅', title: 'Marked task as done', subtitle: 'Portfolio Site', timestamp: '3h ago', avatarInitials: 'JD' },
  ],
};

const TABS = [
  { key: 'assigned', label: 'Assigned to me' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'updated', label: 'Recently updated' },
];

export default function ForYouSection() {
  const [activeTab, setActiveTab] = useState('assigned');

  return (
    <section className="flex-[3_1_480px] rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex gap-4 border-b border-gray-200">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className="border-b-2 px-1 pb-2 text-sm font-medium"
              style={{
                color: isActive ? DASHBOARD_COLORS.textPrimary : DASHBOARD_COLORS.textMuted,
                borderBottomColor: isActive ? DASHBOARD_COLORS.accentGreen : 'transparent',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <p className="mb-1 text-xs font-medium" style={{ color: DASHBOARD_COLORS.textMuted }}>
        Today
      </p>

      <div>
        {TASKS_BY_TAB[activeTab].map((task) => (
          <TaskRow key={task.title} {...task} />
        ))}
      </div>
    </section>
  );
}