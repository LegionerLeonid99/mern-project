import { useState } from 'react';
import TaskRow from './TaskRow';
import { CheckListIcon, MessageIcon, ClockIcon, FolderIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';

// Icon-chip background colours, matching the wireframe's rgba values
// exactly rather than reusing the flat hex tokens — these are
// deliberately translucent so they sit correctly over the white card.
const GREEN_BG = 'var(--accent-bg)';
const BLUE_BG = 'rgba(51,79,215,0.1)';
const NEUTRAL_BG = DASHBOARD_COLORS.neutralIconBg;

/**
 * "For You Feed" + "Task Row Context" user stories (both MVP).
 *
 * Each row's icon colour signals urgency rather than just row type: in
 * "Assigned to me", the two tasks due soon (yesterday / in 2 days) get
 * the green highlight, while the two with no near deadline (no due
 * date / due Friday) stay neutral grey — matching the wireframe's own
 * distinction, not just decoration.
 *
 * "Recently viewed" is a VISIT log, not a change log — it mixes tasks
 * and projects you've opened, worded "Viewed X ago", never "moved to" /
 * "marked Done" (those describe what someone else did, which belongs to
 * Recent Activity, not to your own browsing history). It also has no
 * avatar chips, since there's no "actor" for a page you looked at.
 *
 * Task data is hardcoded for now; there's no backend route for tasks
 * yet (see AGENTS.md), so this will be replaced with real API data
 * once that exists.
 */
const TASKS_BY_TAB = {
  assigned: [
    { icon: CheckListIcon, iconBg: GREEN_BG, iconColor: DASHBOARD_COLORS.accentGreen, title: 'Fix login validation bug', metaLabel: 'Task', metaProject: 'Project Alpha', dueStatus: 'due yesterday', dueStatusColor: DASHBOARD_COLORS.accentRed, timestamp: '2h ago', avatarInitials: 'AM', ariaLabel: "Fix login validation bug, Task in Project Alpha, due yesterday, opens that task" },
    { icon: CheckListIcon, iconBg: GREEN_BG, iconColor: DASHBOARD_COLORS.accentGreen, title: 'Update onboarding wiki', metaLabel: 'Task', metaProject: 'CM6311 Group Project', dueStatus: 'due in 2 days', timestamp: '1 day ago', avatarInitials: 'AM', ariaLabel: 'Update onboarding wiki, Task in CM6311 Group Project, due in 2 days, opens that task' },
    { icon: CheckListIcon, iconBg: NEUTRAL_BG, iconColor: DASHBOARD_COLORS.textMuted, title: 'Write API documentation', metaLabel: 'Task', metaProject: 'Portfolio Site', dueStatus: 'no due date', timestamp: '3 days ago', avatarInitials: 'AM', ariaLabel: 'Write API documentation, Task in Portfolio Site, no due date, opens that task' },
    { icon: CheckListIcon, iconBg: NEUTRAL_BG, iconColor: DASHBOARD_COLORS.textMuted, title: 'Review mobile navigation', metaLabel: 'Task', metaProject: 'Marketing Site Revamp', dueStatus: 'due Friday', timestamp: '4 days ago', avatarInitials: 'AM', ariaLabel: 'Review mobile navigation, Task in Marketing Site Revamp, due Friday, opens that task' },
  ],
  mentions: [
    { icon: MessageIcon, iconBg: BLUE_BG, iconColor: DASHBOARD_COLORS.accentBluePurpleMention, title: 'Darwin commented on "Design dashboard wireframes"', metaLabel: 'Comment', metaProject: 'CM6311 Group Project', timestamp: '3h ago', avatarInitials: 'DA', ariaLabel: "Darwin commented on Design dashboard wireframes, opens the task's comment thread" },
    { icon: MessageIcon, iconBg: BLUE_BG, iconColor: DASHBOARD_COLORS.accentBluePurpleMention, title: 'Chidi mentioned you in "Kanban drag and drop"', metaLabel: 'Mention', metaProject: 'CM6311 Group Project', timestamp: 'yesterday', avatarInitials: 'CH', ariaLabel: 'Chidi mentioned you in Kanban drag and drop, opens that task' },
    { icon: MessageIcon, iconBg: NEUTRAL_BG, iconColor: DASHBOARD_COLORS.textMuted, title: 'Grace replied to your comment on "Invite flow"', metaLabel: 'Reply', metaProject: 'Design Systems Guild', timestamp: '2 days ago', avatarInitials: 'GR', ariaLabel: "Grace replied to your comment on Invite flow, opens the task's comment thread" },
  ],
  updated: [
    { icon: ClockIcon, iconBg: GREEN_BG, iconColor: DASHBOARD_COLORS.accentGreen, title: 'Fix chart labels overlapping on phones', metaLabel: 'Task', metaProject: 'Project Alpha', timestamp: 'Viewed 10 min ago', ariaLabel: 'Fix chart labels overlapping on phones, Task in Project Alpha, viewed 10 minutes ago' },
    { icon: FolderIcon, iconBg: GREEN_BG, iconColor: DASHBOARD_COLORS.accentGreen, title: 'Marketing Site Revamp', metaLabel: 'Project', timestamp: 'Viewed 1h ago', ariaLabel: 'Marketing Site Revamp, Project, viewed 1 hour ago' },
    { icon: ClockIcon, iconBg: NEUTRAL_BG, iconColor: DASHBOARD_COLORS.textMuted, title: 'Write API documentation', metaLabel: 'Task', metaProject: 'Portfolio Site', timestamp: 'Viewed yesterday', ariaLabel: 'Write API documentation, Task in Portfolio Site, viewed yesterday' },
  ],
};

const TABS = [
  { key: 'assigned', label: 'Assigned to me' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'updated', label: 'Recently viewed' },
];

// The tallest tab (currently "Assigned to me", 4 rows) sets how many row
// slots every tab reserves, so switching tabs never changes this card's
// height — see the filler rows below instead of a guessed pixel minHeight,
// which drifted out of sync with the real row height and let the card (and
// the sidebar stretched next to it) visibly resize/jump between tabs.
const MAX_ROWS = Math.max(...Object.values(TASKS_BY_TAB).map((list) => list.length));

export default function ForYouSection() {
  // Tab state lives here, not in a parent and not in Context, because
  // nothing outside this section needs to know which tab is active —
  // matches the team's decision to skip Context API since plain
  // useState already covers this app's needs.
  const [activeTab, setActiveTab] = useState('assigned');
  const tasks = TASKS_BY_TAB[activeTab];
  const fillerCount = MAX_ROWS - tasks.length;

  return (
    <section aria-label="For you" style={{ background: 'var(--bg)', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '20px 20px 8px' }}>
      <div style={{ marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>For you</h2>
        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>Your work, prioritised for today</p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, margin: '20px 0 22px', borderBottom: `1px solid ${DASHBOARD_COLORS.border}` }}>
        <div style={{ display: 'flex', gap: 28 }}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                style={{ fontSize: 13, fontWeight: 600, padding: '0 0 10px', marginBottom: -1, border: 'none', borderBottom: `2px solid ${isActive ? DASHBOARD_COLORS.accentGreen : 'transparent'}`, background: 'none', cursor: 'pointer', color: isActive ? DASHBOARD_COLORS.textPrimary : DASHBOARD_COLORS.textMuted }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginBottom: 4 }}>
        <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: DASHBOARD_COLORS.textFaint }}>Today</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {tasks.map((task, index) => (
          // task.icon is a component reference (e.g. CheckListIcon), not
          // an element — wrapping it so TaskRow can call it with its own
          // size/color without every entry above needing JSX syntax.
          <TaskRow
            key={task.title}
            {...task}
            icon={({ size, color }) => <task.icon size={size} color={color} />}
            showBorder={index !== MAX_ROWS - 1}
          />
        ))}
        {/* Empty, unfocusable slots that reproduce a real row's exact
            padding/border so the shorter tabs ("Mentions", "Recently
            viewed") take up the same height as the longest one instead
            of shrinking the card around them. */}
        {Array.from({ length: fillerCount }).map((_, i) => (
          <div
            key={`filler-${i}`}
            aria-hidden="true"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '14px 8px',
              borderBottom: tasks.length + i !== MAX_ROWS - 1 ? `1px solid ${DASHBOARD_COLORS.rowBorder}` : 'none',
            }}
          >
            <span style={{ width: 34, height: 34, flex: 'none' }} />
          </div>
        ))}
      </div>
    </section>
  );
}