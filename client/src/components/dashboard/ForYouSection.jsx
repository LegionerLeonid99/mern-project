import { useId, useRef, useState } from 'react';
import TaskRow from './TaskRow';
import { CheckListIcon, MessageIcon, ClockIcon } from './dashboardIcons';
import { DASHBOARD_COLORS } from './dashboardColors';
import useForYouFeed, { BLUE_BG, MAX_ROWS } from './useForYouFeed';

/**
 * "For You" feed (user stories: For You Feed, Task Row Context).
 *
 * - Assigned to me: GET /api/tasks filtered to the signed-in user's open tasks,
 *   newest assignment first (updatedAt/createdAt; there is no 'assigned at'
 *   field). Due urgency only colours each row's icon.
 * - Mentions: GET /api/dashboard/mentions, the task comments that @-mention the
 *   user. Clicking one opens that comment on the task's board (utils/taskLinks.js).
 * - Recently viewed: a visit log (utils/recentViews.js), not a change log, so rows
 *   say "Viewed X ago" and have no actor avatar. It is stored per browser.
 *
 * Loading, polling and the "New" tracking live in useForYouFeed.js; this file only
 * renders the tabs and rows it returns.
 */
// Icon and two-line message for a tab with no rows (not loading, not an error).
const EMPTY_TAB_ICON = {
  assigned: CheckListIcon,
  mentions: MessageIcon,
  updated: ClockIcon,
};
const EMPTY_TAB_COPY = {
  assigned: { title: "You're all caught up", subtitle: 'Nothing assigned to you right now.' },
  mentions: { title: 'No mentions yet', subtitle: "Comments and mentions will show up here." },
  updated: { title: 'Nothing viewed yet', subtitle: 'Tasks and projects you open will show up here.' },
};
const TABS = [
  { key: 'assigned', label: 'Assigned to me' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'updated', label: 'Recently viewed' },
];

export default function ForYouSection() {
  // Tab state is local; nothing outside this section needs it.
  const [activeTab, setActiveTab] = useState('assigned');
  const tabListId = useId();
  const tabRefs = useRef([]);
  const {
    assignedStatus,
    assignedTasks,
    assignedNewCount,
    loadAssigned,
    mentionsStatus,
    mentionRows,
    mentionsNewCount,
    loadMentions,
    recentViews,
  } = useForYouFeed();
  const tasks =
    activeTab === 'assigned'
      ? assignedTasks
      : activeTab === 'mentions'
        ? mentionRows
        : recentViews;

  // Only the assigned and mentions tabs fetch; recently viewed reads localStorage.
  const isLoading =
    (activeTab === 'assigned' && assignedStatus === 'loading') ||
    (activeTab === 'mentions' && mentionsStatus === 'loading');
  const isError =
    (activeTab === 'assigned' && assignedStatus === 'error') ||
    (activeTab === 'mentions' && mentionsStatus === 'error');
  const isTrulyEmpty = !isLoading && !isError && tasks.length === 0;

  // Every state renders MAX_ROWS slots so the card height never changes. The truly
  // empty case is one centred block instead.
  let slots = [];
  if (isLoading) {
    slots = [{ type: 'message', text: activeTab === 'mentions' ? 'Loading mentions…' : 'Loading your tasks…' }];
  } else if (isError) {
    slots = [{
      type: 'message',
      text: activeTab === 'mentions' ? "Couldn't load your mentions." : "Couldn't load your tasks.",
      retry: true,
    }];
  } else if (!isTrulyEmpty) {
    slots = tasks.map((task) => ({ type: 'task', task }));
  }
  while (slots.length < MAX_ROWS) slots.push({ type: 'filler' });

  return (
    <section aria-label="For you" className="rounded-[10px] border border-t-[3px] border-[var(--border)] border-t-[var(--accent)] bg-[var(--bg)] px-5 pt-5 pb-2">
      <div className="mb-1">
        <h2 className="m-0 text-base font-bold text-[var(--text-h)]">For you</h2>
        <p className="m-0 mt-0.5 text-[12.5px] text-[var(--text)]">Your work, prioritised for today</p>
      </div>

      <div className="mt-5 mb-[22px] flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]">
        <div role="tablist" aria-label="For you views" className="flex flex-wrap gap-x-5 gap-y-2">
          {TABS.map((tab, index) => {
            const isActive = activeTab === tab.key;
            // Unread count beside the tab label; clears per row as rows are opened.
            const badgeCount = tab.key === 'assigned' ? assignedNewCount : tab.key === 'mentions' ? mentionsNewCount : 0;
            const badgeColor = tab.key === 'mentions' ? DASHBOARD_COLORS.accentBluePurpleMention : DASHBOARD_COLORS.accentGreen;
            const badgeBg = tab.key === 'mentions' ? BLUE_BG : 'var(--accent-bg)';
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`${tabListId}-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`${tabListId}-panel`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                onKeyDown={(event) => {
                  let nextIndex = -1;
                  if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = TABS.length - 1;
                  if (nextIndex !== -1) {
                    event.preventDefault();
                    setActiveTab(TABS[nextIndex].key);
                    tabRefs.current[nextIndex]?.focus();
                  }
                }}
                className={`-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 pb-2.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isActive ? 'border-[var(--accent)] text-[var(--text-h)]' : 'border-transparent text-[var(--text)]'
                }`}
              >
                {tab.label}
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} new`}
                    className="inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold"
                    style={{ background: badgeBg, color: badgeColor }}
                  >
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" id={`${tabListId}-panel`} aria-labelledby={`${tabListId}-tab-${activeTab}`}>
      {isTrulyEmpty ? (
        // Centred empty state, the same height as MAX_ROWS rows.
        <div
          role="status"
          className="flex h-80 flex-col items-center justify-center gap-1 px-2 text-center"
        >
          <span className="mb-0.5 flex size-10 items-center justify-center rounded-full bg-[var(--accent-bg)]">
            {(() => {
              const EmptyIcon = EMPTY_TAB_ICON[activeTab];
              return <EmptyIcon size={18} color={DASHBOARD_COLORS.accentGreen} />;
            })()}
          </span>
          <p className="m-0 text-sm font-bold text-[var(--text-h)]">
            {EMPTY_TAB_COPY[activeTab]?.title || 'Nothing here yet'}
          </p>
          <p className="m-0 text-[12.5px] text-[var(--text)]">
            {EMPTY_TAB_COPY[activeTab]?.subtitle || ''}
          </p>
        </div>
      ) : (
      <div className="flex flex-col">
        {slots.map((slot, index) => {
          const showBorder = index !== MAX_ROWS - 1;
          if (slot.type === 'task') {
            const { task } = slot;
            return (
              // task.icon is a component reference, so wrap it for TaskRow.
              <TaskRow
                // commentId/taskId is unique per row; title alone can collide.
                key={task.commentId || task.taskId || task.title}
                {...task}
                icon={({ size, color }) => <task.icon size={size} color={color} />}
                showBorder={showBorder}
              />
            );
          }
          if (slot.type === 'message') {
            // Same structure as TaskRow so the message row has the same height.
            return (
              <div
                key="status-slot"
                role={isError ? 'alert' : 'status'}
                className={`box-border flex h-20 items-center gap-4 px-2 py-3.5 ${showBorder ? 'border-b border-[var(--border)]' : ''}`}
              >
                <span className="size-[34px] flex-none" aria-hidden="true" />
                <div className="min-w-0 flex-auto">
                  <p className="m-0 text-sm font-semibold text-[var(--text-h)]">{slot.text}</p>
                  <p className="m-0 mt-0.5 text-[12.5px] text-[var(--text)]">
                    {slot.retry ? (
                      <button
                        type="button"
                        onClick={activeTab === 'mentions' ? loadMentions : loadAssigned}
                        className="cursor-pointer p-0 text-[12.5px] font-semibold text-[var(--accent)]"
                      >
                        Try again
                      </button>
                    ) : (
                      ' '
                    )}
                  </p>
                </div>
              </div>
            );
          }
          // Faint skeleton row with the same box as a real row, so tabs with fewer items
          // keep the same card height.
          return (
            <div
              key={`filler-${index}`}
              aria-hidden="true"
              className={`box-border flex h-20 items-center gap-4 px-2 py-3.5 opacity-35 ${showBorder ? 'border-b border-[var(--border)]' : ''}`}
            >
              <span className="size-[34px] flex-none rounded-lg bg-[var(--code-bg)]" />
              <div className="min-w-0 flex-auto">
                {/* Same title/subtitle gap as TaskRow. */}
                <span className="block h-2.5 w-[38%] rounded bg-[var(--border)]" />
                <span className="mt-0.5 block h-2 w-[24%] rounded bg-[var(--border)]" />
              </div>
            </div>
          );
        })}
      </div>
      )}
      </div>
    </section>
  );
}