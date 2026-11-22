import { useState } from 'react';
import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import AIContextPanel from './AIContextPanel';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';
import RecentActivity from './RecentActivity';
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <StatCardsRow />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, alignItems: 'stretch' }}>
            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
              <ForYouSection />
              <RecentActivity
                onSeeAllClick={(e) => {
                  e.preventDefault();
                  window.location.hash = '#activity';
                }}
              />
            </div>

            <div style={{ gridColumn: 'span 1', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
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