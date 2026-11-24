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
  // Greet the signed-in account (or the locally saved profile name).
  const identity = getSessionIdentity();
  const greetingName = (identity?.name || 'there').trim().split(/\s+/)[0];
  const [invitationsDismissed, setInvitationsDismissed] = useState(false);
  // Real pending-invitation count from GET /api/dashboard/my-invitations
  // (was previously hardcoded to 2 regardless of the signed-in account).
  const [invitationCount, setInvitationCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchMyInvitations()
      .then((data) => {
        if (!cancelled) setInvitationCount(Array.isArray(data) ? data.length : 0);
      })
      .catch(() => {
        // Signed out, or server unreachable — treat as "nothing to show"
        // rather than surfacing an error pill on the dashboard.
        if (!cancelled) setInvitationCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Whether the signed-in user has any projects yet. null while we don't
  // know yet (still loading, or the request failed before resolving).
  // Previously this fell through to the normal (projects-filled)
  // dashboard while loading, on the theory that most visits are
  // returning users — but that meant a genuinely new account saw a
  // flash of fake-looking populated widgets (stat cards, invitations
  // count, project progress bars) before flipping to FirstTimeDashboard
  // a moment later. Rendering a lightweight loading state instead avoids
  // that flash in both directions.
  const [hasProjects, setHasProjects] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const checkProjects = () => {
      // GET /api/projects is scoped server-side to projects the signed-in
      // user is a member of (see server/routes/projectRoutes.js), so an
      // empty list here genuinely means this account has no projects yet.
      fetchProjects()
        .then((projects) => {
          if (!cancelled) setHasProjects(Array.isArray(projects) && projects.length > 0);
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

  if (hasProjects === null) {
    return (
      <div style={{ width: '100%', flex: '0 1 auto', display: 'flex', flexDirection: 'column' }}>
        {/* Explicit neutral "Welcome" rather than letting this fall back to
            WelcomeStrip's own default ("Welcome back") — without this, a
            brand-new account saw "Welcome back" flash here for a moment
            before flipping to FirstTimeDashboard's "Welcome" once
            hasProjects resolved to false, which read as the wrong
            (returning-user) dashboard appearing first. */}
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
                  // Same mine=1 scoping StatCardsRow's "My tasks" card uses —
                  // without it this showed every task in the user's
                  // projects, not just theirs. TaskWorkspace.jsx now shows
                  // an "AI context" / "No AI context" badge on every row
                  // (see mapDbTask's hasContext field), so this list doubles
                  // as the coverage view this link is meant to be.
                  window.location.hash = '#tasksitems?mine=1';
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