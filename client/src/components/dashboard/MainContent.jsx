import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import AIContextPanel from './AIContextPanel';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';
import RecentActivity from './RecentActivity';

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
 *
 * userName/statusLine and the invitation/project data passed down are
 * hardcoded for now — no backend routes exist yet for users,
 * invitations, projects or tasks.
 */
export default function MainContent() {
  return (
    <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
      <WelcomeStrip
        userName="Amira"
        statusLine="Here's an overview of your work and what needs attention."
      >
        <InvitationsBar
          invitationCount={2}
          onReviewClick={() => console.log('Review clicked')}
          onDismissClick={() => console.log('Dismiss invitations clicked')}
        />
      </WelcomeStrip>

      <div style={{ margin: '0 clamp(20px, 4vw, 56px) 0', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <StatCardsRow />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, alignItems: 'stretch' }}>
            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
              <ForYouSection />
              <RecentActivity onSeeAllClick={() => console.log('See all activity clicked')} />
            </div>

            <div style={{ gridColumn: 'span 1', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
              <AIContextPanel onViewAllClick={() => console.log('View all AI context clicked')} />
              <ProjectProgressCard />
              <UpcomingCard
                eventDay="22"
                eventMonth="Nov"
                eventTitle="Portfolio review"
                eventTime="10:30 AM"
                eventProject="Portfolio Site"
                onViewCalendarClick={() => console.log('View calendar clicked')}
              />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}