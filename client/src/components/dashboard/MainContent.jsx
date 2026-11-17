import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';
import RecentActivity from './RecentActivity';
import { getSessionIdentity } from '../../utils/preferences';

/**
 * The full "main content" area of the user dashboard — everything that
 * sits inside the layout's <main>, independent of Menu/Header/Footer
 * (which a teammate owns separately, per AGENTS.md). Assembling it here
 * means this one component is all that needs dropping into the layout
 * shell once it's ready, rather than wiring seven separate imports into it.
 *
 * The nested wrapper divs and their exact margin/gap values mirror the
 * structure in Main.dc.html (welcome strip → invitations → a "main
 * column" div → an inner flex-column holding the stat cards row, the
 * two-column "For you" + sidebar row, and now Recent Activity as its own
 * full-width row below that) — reproduced here rather than flattened, so
 * the spacing matches the wireframe exactly.
 *
 * userName/statusLine and all the event/project data passed down stay
 * hardcoded here for now, same reason as in the individual components:
 * no backend routes exist yet for users, invitations, projects or tasks.
 */
export default function MainContent() {
  // Greet the signed-in account (or the locally saved profile name).
  // "Amira" was a wireframe placeholder — showing it after login made the
  // dashboard identity disagree with the header/menu, which was confusing.
  const identity = getSessionIdentity();
  const greetingName = (identity?.name || 'there').trim().split(/\s+/)[0];

  return (
    <div style={{ flex: '1 1 auto', width: '100%', display: 'flex', flexDirection: 'column', paddingBottom: 32 }}>
      <WelcomeStrip
        userName={greetingName}
        statusLine="Here's an overview of your work and what needs attention."
        onNewTaskClick={() => {
          window.location.hash = '#kanban';
        }}
      />

      <InvitationsBar
        invitationCount={2}
        projectNames={['Design Systems Guild', 'Marketing Site Revamp']}
        onReviewClick={() => {
          window.location.hash = '#projects';
        }}
      />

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
                onViewCalendarClick={() => {
                  window.location.hash = '#tasksdue';
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            <RecentActivity
              onSeeAllClick={() => {
                window.location.hash = '#tasksitems';
              }}
            />
            <div aria-hidden="true" style={{ flex: '1 1 220px', minWidth: 220, maxWidth: 280 }} />
          </div>
          
        </div>
      </div>
    </div>
  );
}