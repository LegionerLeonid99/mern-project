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
 * The #home dashboard body, rendered inside App.jsx's <main> (so a <div>, not a second
 * <main>). WelcomeStrip takes InvitationsBar as its top-right child, then StatCardsRow
 * and a second row share one 4-column grid so their edges line up: ForYouSection and
 * RecentActivity span 3 columns, and AIContextPanel, ProjectProgressCard and
 * UpcomingCard stack in the 4th.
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
      <div className="flex w-full flex-col">
        <WelcomeStrip greeting="Welcome" userName={greetingName} statusLine="Loading your dashboard…" />
        <div
          role="status"
          aria-live="polite"
          className="mx-[clamp(20px,4vw,56px)] mb-10 py-12 text-center"
        >
          <p className="m-0 text-[13.5px] text-[var(--text)]">Loading…</p>
        </div>
      </div>
    );
  }

  if (hasProjects === false) {
    return (
      <div className="flex w-full flex-col">
        <WelcomeStrip greeting="Welcome" userName={greetingName} statusLine="Let's get your workspace set up." />
        <div className="mx-[clamp(20px,4vw,56px)] mb-10">
          <NewUserSetupCard compact onCreated={() => setHasProjects(true)} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col">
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

      <div className="mx-[clamp(20px,4vw,56px)] mb-10 flex flex-col gap-6">
        <div className="flex flex-col gap-9">
          <StatCardsRow />

          {/* One column on phones, a 3+1 split from lg (matching StatCardsRow's breakpoint).
              Stretch makes both columns equally tall; the right column spreads its cards with
              justify-between and Recent activity flexes to the left column's bottom, so no
              card changes height with its data. */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4 lg:gap-3">
            {/* Left column: a fixed 24px gap between For you and Recent activity. */}
            {/* Below lg both columns are display: contents, so order-* can interleave the cards
                into the phone order: AI prompts, For you, Project progress, Upcoming, Recent
                activity. From lg up they are the two flex columns. */}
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
                  // mine=1 scopes to the user's own tasks; hasContext=1 pre-applies the
                  // "AI context" = "Logged" filter, matching this panel's count.
                  window.location.hash = '#tasksitems?mine=1&hasContext=1';
                }}
              /></div>
              <div className="order-3 min-w-0 lg:order-none"><ProjectProgressCard /></div>
              <div className="order-4 min-w-0 lg:order-none"><UpcomingCard
                onViewAllClick={() => {
                  // Matches the sidebar's Calendar link: the personal calendar.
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