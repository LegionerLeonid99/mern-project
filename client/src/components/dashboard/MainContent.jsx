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
import { fetchOnboardingStatus } from '../../api/projects';
import { useUserProfile } from '../../utils/preferences';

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
  const [onboarding, setOnboarding] = useState(null);
  const [setupDismissed, setSetupDismissed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const checkOnboarding = (signal, resetDismiss = false) => {
      fetchOnboardingStatus({ signal })
        .then((data) => {
          if (!signal?.aborted) {
            setOnboarding(data);
            if (resetDismiss) setSetupDismissed(false);
          }
        })
        .catch(() => {
          if (!signal?.aborted) setOnboarding(null);
        });
    };

    checkOnboarding(controller.signal);
    const onProjectsRefresh = () => checkOnboarding();
    const onSessionRefresh = () => checkOnboarding(undefined, true);
    window.addEventListener('projectschange', onProjectsRefresh);
    window.addEventListener('sessionchange', onSessionRefresh);
    return () => {
      controller.abort();
      window.removeEventListener('projectschange', onProjectsRefresh);
      window.removeEventListener('sessionchange', onSessionRefresh);
    };
  }, []);

  return (
    <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
      <WelcomeStrip
        userName={greetingName}
        statusLine="Here's an overview of your work and what needs attention."
      >
        {!invitationsDismissed && (
          <InvitationsBar
            invitationCount={2}
            onReviewClick={() => {
              window.location.hash = '#invitations';
            }}
            onDismissClick={() => setInvitationsDismissed(true)}
          />
        )}
      </WelcomeStrip>

      <div style={{ margin: '0 clamp(20px, 4vw, 56px) 40px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {onboarding?.needsSetup && !setupDismissed && (
          <NewUserSetupCard
            compact
            onCreated={() => setOnboarding({ needsSetup: false, ownProjectCount: 1 })}
            onSkip={() => setSetupDismissed(true)}
          />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <StatCardsRow />

          {/* Responsive grid: stacked single column on mobile, 3+1 split at lg
              (lg matches StatCardsRow's 4-column breakpoint so card edges align). */}
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-6 lg:col-span-3">
              <ForYouSection />
              <RecentActivity
                onSeeAllClick={(e) => {
                  e.preventDefault();
                  window.location.hash = '#activity';
                }}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-6 lg:col-span-1">
              <AIContextPanel
                onViewAllClick={(e) => {
                  e.preventDefault();
                  window.location.hash = '#tasksitems';
                }}
              />
              <ProjectProgressCard />
              <UpcomingCard
                onViewAllClick={() => {
                  window.location.hash = '#tasksdue';
                }}
              />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}