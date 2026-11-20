import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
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
 * its top-right child, then a flex column holding StatCardsRow, a
 * two-column row (ForYouSection on the left, ProjectProgressCard +
 * UpcomingCard stacked on the right), and finally RecentActivity as its
 * own full-width row underneath.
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

          <div style={{ display: 'flex', gap: 32, alignItems: 'stretch', flexWrap: 'wrap' }}>
            <ForYouSection />

            <div style={{ flex: '1 1 220px', minWidth: 220, maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 36 }}>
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

          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            <RecentActivity onSeeAllClick={() => console.log('See all activity clicked')} />
            <div aria-hidden="true" style={{ flex: '1 1 220px', minWidth: 220, maxWidth: 280 }} />
          </div>

        </div>
      </div>
    </div>
  );
}