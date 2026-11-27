import { useEffect, useId, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import NewUserSetupCard from '../components/NewUserSetupCard';
import { fetchOnboardingStatus } from '../api/projects';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

/**
 * Workspace setup page (#setup) shown after registration or via empty-state links.
 * Queries GET /api/projects/onboarding so returning users with projects see a quick
 * status banner with links to #home / #projects while still allowing new project creation.
 */
export default function Setup() {
  const [onboarding, setOnboarding] = useState(null);
  const [loading, setLoading] = useState(true);
  const headingId = useId();

  useEffect(() => {
    const controller = new AbortController();
    const loadStatus = (signal) => {
      fetchOnboardingStatus({ signal })
        .then((data) => {
          if (!signal?.aborted) setOnboarding(data);
        })
        .catch(() => {})
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    };

    loadStatus(controller.signal);
    const onRefresh = () => loadStatus();
    window.addEventListener('projectschange', onRefresh);
    window.addEventListener('sessionchange', onRefresh);
    return () => {
      controller.abort();
      window.removeEventListener('projectschange', onRefresh);
      window.removeEventListener('sessionchange', onRefresh);
    };
  }, []);

  return (
    <section
      aria-labelledby={headingId}
      className="layout-container mx-auto w-full max-w-4xl space-y-6 text-left"
    >
      <div className="border-b border-[var(--border)] pb-4">
        <Breadcrumb
          trail={[
            {
              label: 'Home',
              onClick: () => {
                window.location.hash = '#home';
              },
            },
            { label: 'Workspace Setup' },
          ]}
        />
        <h1
          id={headingId}
          className="!m-0 !text-2xl !font-bold !tracking-tight text-[var(--text-h)] sm:!text-[28px]"
        >
          Set up your workspace
        </h1>
        <p className="mt-1 text-sm text-[var(--text)]">
          Launch your first real project or add another workspace board.
        </p>
      </div>

      {!loading && onboarding && onboarding.ownProjectCount > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-3 text-xs text-[var(--text-h)]"
        >
          <span>
            You already have <strong>{onboarding.ownProjectCount}</strong> active{' '}
            {onboarding.ownProjectCount === 1 ? 'project' : 'projects'} in your workspace.
          </span>
          <div className="flex items-center gap-3">
            <a href="#home" className={`font-semibold text-[var(--accent)] hover:underline ${focusRing}`}>
              Go to Home →
            </a>
            <a href="#projects" className={`font-semibold text-[var(--accent)] hover:underline ${focusRing}`}>
              View Projects →
            </a>
          </div>
        </div>
      )}

      <NewUserSetupCard
        headingLevel="h2"
        onCreated={() => window.location.assign('#kanban')}
      />
    </section>
  );
}
