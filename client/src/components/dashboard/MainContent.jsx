import { useEffect, useState } from 'react';
import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import AIContextPanel from './AIContextPanel';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';
import RecentActivity from './RecentActivity';
import NewUserSetupCard from '../NewUserSetupCard';
import { useUserProfile } from '../../utils/preferences';
import { api as fetchProjects } from '../../api/projects';
import { fetchMyInvitations } from '../../api/dashboard';

/**
 * Renders the full #home dashboard body inside App.jsx's own <main>
 * (Menu/Header/Footer are rendered separately by App.jsx, not here).
 * Uses a <div> rather than a second <main>, since App.jsx already
 * provides the page's single <main> landmark.
 *
 * Layout: WelcomeStrip renders first with InvitationsBar passed in as
 * its top-right child, then a flex column holding StatCardsRow and a
 * second row below it. Both StatCardsRow and that second row use the
 * same 4-column grid (same column count and gap), so their column
 * edges line up exactly: the second row's left side (ForYouSection
 * stacked above RecentActivity) spans the first 3 columns — the same
 * width as the first 3 stat cards combined — and its right side
 * (AIContextPanel, then ProjectProgressCard, then UpcomingCard,
 * stacked in that order) spans the 4th column, lining up under the
 * "Active projects" stat card.
 */
export default function MainContent() {
  // Reactively greet the signed-in account so user swaps update the banner live.
  const [profile] = useUserProfile();
  const displayName = profile?.name && profile.name !== 'Guest' ? profile.name : 'there';
  const greetingName = displayName.trim().split(/\s+/)[0];
  const [invitationsDismissed, setInvitationsDismissed] = useState(false);
  // Real pending-invitation count from GET /api/dashboard/my-invitations.
  const [invitationCount, setInvitationCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const loadInvites = () => {
      fetchMyInvitations()
        .then((data) => {
          if (!cancelled) setInvitationCount(Array.isArray(data) ? data.length : 0);
        })
        .catch(() => {
          if (!cancelled) setInvitationCount(0);
        });
    };
    loadInvites();
    window.addEventListener('sessionchange', loadInvites);
    return () => {
      cancelled = true;
      window.removeEventListener('sessionchange', loadInvites);
    };
  }, []);

  const [hasProjects, setHasProjects] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const checkProjects = () => {
      fetchProjects()
        .then((projects) => {
          if (!cancelled) setHasProjects(Array.isArray(projects) && projects.length > 0);
        })
        .catch(() => {
          if (!cancelled) setHasProjects(true);
        });
    };

    checkProjects();
    window.addEventListener('projectschange', checkProjects);
    window.addEventListener('sessionchange', checkProjects);
    return () => {
      cancelled = true;
      window.removeEventListener('projectschange', checkProjects);
      window.removeEventListener('sessionchange', checkProjects);
    };
  }, []);

  if (hasProjects === null) {
    return (
      <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
        <WelcomeStrip greeting="Welcome" userName={greetingName} statusLine="Loading your dashboard…" />
        <div
          role="status"
          aria-live="polite"
          style={{ margin: '0 clamp(20px, 4vw, 56px) 40px', padding: '48px 0', textAlign: 'center' }}
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text)' }}>Loading…</p>
        </div>
      </div>
    );
  }

  if (hasProjects === false) {
    return (
      <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
        <WelcomeStrip greeting="Welcome" userName={greetingName} statusLine="Let's get your workspace set up." />
        <div style={{ margin: '0 clamp(20px, 4vw, 56px) 40px' }}>
          <NewUserSetupCard compact onCreated={() => setHasProjects(true)} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
      <WelcomeStrip
        userName={greetingName}
        statusLine="Here's an overview of your work and what needs attention."
      >
        {!invitationsDismissed && invitationCount > 0 && (
          <InvitationsBar
            invitationCount={invitationCount}
            onReviewClick={() => {
              window.location.hash = '#invitations';
            }}
            onDismissClick={() => setInvitationsDismissed(true)}
          />
        )}
      </WelcomeStrip>

      <div style={{ margin: '0 clamp(20px, 4vw, 56px) 40px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <StatCardsRow />

          {/* Responsive grid: stacked single column on mobile, 3+1 split at lg
              (lg matches StatCardsRow's 4-column breakpoint so card edges
              align). The grid's default items-stretch makes both column
              divs the same height (so Upcoming's bottom edge lines up
              with RecentActivity's, whichever column is naturally
              taller — this bottom-alignment is the whole point, confirmed
              Sprint 6 after briefly trying items-start instead, which
              dropped it) — but each column is `justify-between`, so any
              leftover height that stretch creates becomes extra *gap*
              between that column's cards, never extra height on any one
              card. That's the key difference from the bug this used to
              have: earlier, a card with `flex: 1` soaked up the whole
              leftover amount itself and visibly grew depending on how
              much data it had; now every card (ForYouSection,
              RecentActivity, AIContextPanel, ProjectProgressCard,
              UpcomingCard) keeps its own fixed, data-independent height
              always, and only the space between cards changes. */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4 lg:gap-3">
            {/* Left column: a fixed 24px gap between For you and Recent activity;
                For you keeps its constant height and Recent activity flexes to
                take whatever is left, so its bottom edge lands on Upcoming's
                (the right column's bottom) with "All activity" pinned to it. */}
            {/* Below lg both columns use display: contents, so their cards become
                direct grid items and `order-*` can interleave them into the
                phone order: AI prompts, For you, Project progress, Upcoming,
                Recent activity. From lg up they're the two flex columns. */}
            <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-6 lg:col-span-3">
              <div className="order-2 min-w-0 lg:order-none"><ForYouSection /></div>
              <div className="order-5 min-w-0 lg:order-none lg:flex lg:flex-1 lg:flex-col"><RecentActivity
                onSeeAllClick={(e) => {
                  e.preventDefault();
                  window.location.hash = '#activity';
                }}
              /></div>
            </div>

            <div className="contents min-w-0 lg:flex lg:flex-col lg:justify-between lg:gap-6 lg:col-span-1">
              <div className="order-1 min-w-0 lg:order-none"><AIContextPanel
                onViewAllClick={(e) => {
                  e.preventDefault();
                  // mine=1: same scoping StatCardsRow's "My tasks" card uses,
                  // so this only shows the signed-in user's own tasks.
                  // hasContext=1: pre-applies TaskWorkspace.jsx's "AI
                  // context" = "Logged" filter token, so this link lands on
                  // only the tasks that actually have a prompt logged,
                  // matching what this panel's own stat line counts —
                  // rather than every one of the user's open tasks with a
                  // badge showing which ones qualify.
                  window.location.hash = '#tasksitems?mine=1&hasContext=1';
                }}
              /></div>
              <div className="order-3 min-w-0 lg:order-none"><ProjectProgressCard /></div>
              <div className="order-4 min-w-0 lg:order-none"><UpcomingCard
                onViewAllClick={() => {
                  // The sidebar's own home-menu "Calendar" link (Menu.jsx)
                  // goes to the user's personal calendar, not a project's
                  // Kanban-scoped one (#tasksdue/#kanban?view=calendar) — this
                  // card's "View all" should land in that same place.
                  window.location.hash = '#personalcalendar';
                }}
              /></div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}