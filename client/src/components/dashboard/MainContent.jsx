import { useEffect, useState } from 'react';
import WelcomeStrip from './WelcomeStrip';
import InvitationsBar from './InvitationsBar';
import StatCardsRow from './StatCardsRow';
import ForYouSection from './ForYouSection';
import AIContextPanel from './AIContextPanel';
import ProjectProgressCard from './ProjectProgressCard';
import UpcomingCard from './UpcomingCard';
import RecentActivity from './RecentActivity';
import FirstTimeDashboard from './FirstTimeDashboard';
import { getSessionIdentity } from '../../utils/preferences';
import { getSession } from '../../api/auth';
import { api as fetchProjects } from '../../api/projects';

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
  // Greet the signed-in account (or the locally saved profile name).
  const identity = getSessionIdentity();
  const greetingName = (identity?.name || 'there').trim().split(/\s+/)[0];
  const [invitationsDismissed, setInvitationsDismissed] = useState(false);

  // Whether the signed-in user has any projects yet. null while we don't
  // know (still loading, or the request failed) — in that case we show
  // the normal dashboard rather than flash the empty state and then
  // immediately replace it, since most visits are returning users with
  // projects already.
  const [hasProjects, setHasProjects] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const checkProjects = () => {
      // GET /api/projects returns every project in the workspace, not just
      // this user's — it's shared with the sidebar and header search, which
      // are meant to show everything. So "does this user have a project
      // yet" has to be worked out here, by checking whether their email is
      // in each project's members list, rather than just checking the
      // list's length.
      const myEmail = (getSession()?.user?.email || '').toLowerCase();
      fetchProjects()
        .then((projects) => {
          if (cancelled) return;
          const isMine = (project) =>
            Array.isArray(project.members) && project.members.some((m) => m.email?.toLowerCase() === myEmail);
          setHasProjects(myEmail ? projects.some(isMine) : Array.isArray(projects) && projects.length > 0);
        })
        .catch(() => {
          // Can't tell either way (signed out, server unreachable) — fall
          // back to the normal dashboard rather than block on an error.
          if (!cancelled) setHasProjects(true);
        });
    };

    checkProjects();
    // FirstTimeDashboard (and the Projects page) dispatch this after a
    // successful create, so the dashboard can switch away from the empty
    // state without needing a full page reload.
    window.addEventListener('projectschange', checkProjects);
    return () => {
      cancelled = true;
      window.removeEventListener('projectschange', checkProjects);
    };
  }, []);

  if (hasProjects === false) {
    return (
      <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
        <WelcomeStrip greeting="Welcome" userName={greetingName} statusLine="Let's get your workspace set up." />
        <FirstTimeDashboard onProjectCreated={() => setHasProjects(true)} />
      </div>
    );
  }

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