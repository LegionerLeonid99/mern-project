import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';

/**
 * The full "main content" area of the user dashboard — everything that
 * sits inside the layout's <main>, independent of Sidebar/Header/Footer
 * (which a teammate owns separately). Assembling it here means this
 * one component is all that needs dropping into the layout shell once
 * it's ready, rather than wiring six separate imports into it.
 *
 * userName/statusLine/invitation and event data stay hardcoded here
 * for now, same reason as in the individual components: no backend
 * routes exist yet for users, invitations, projects or tasks.
 */
export default function MainContent() {
  return (
    <div className="flex flex-col gap-4">
      <WelcomeStrip
        userName="Amira"
        statusLine="You have 2 tasks due this week"
        onNewTaskClick={() => console.log('New task clicked')}
      />

      <InvitationsBar
        invitationCount={2}
        projectNames={['Design Systems Guild', 'Marketing Site Revamp']}
        onReviewClick={() => console.log('Review clicked')}
      />

      <div className="mx-6">
        <StatCardsRow />
      </div>

      <div className="mx-6 flex gap-8">
        <ForYouSection />

        <div className="flex flex-1 max-w-[280px] flex-col gap-4">
          <ProjectProgressCard />
          <UpcomingCard
            eventTitle="Portfolio review"
            eventDate="22 Nov, 10:30 AM"
            onViewCalendarClick={() => console.log('View calendar clicked')}
          />
        </div>
      </div>
    </div>
  );
}