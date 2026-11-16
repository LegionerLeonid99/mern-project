import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "Project Progress" user story (non-MVP). Dark card with a progress
 * bar per project. Percentages are hardcoded for now — there's no
 * backend route for projects yet (see AGENTS.md).
 *
 * Each bar's percentage is also written out as text, not just shown as
 * a bar width, so the value isn't lost for anyone using a screen reader
 * or who can't easily judge relative bar lengths.
 */
const PROJECTS = [
  { name: 'Project Alpha', percent: 72, color: DASHBOARD_COLORS.accentGreen },
  { name: 'Portfolio Site', percent: 48, color: DASHBOARD_COLORS.accentBlue },
  { name: 'CM6311 Group', percent: 86, color: DASHBOARD_COLORS.accentPurple },
];

export default function ProjectProgressCard() {
  return (
    <div className="rounded-lg bg-[#0B1F1A] p-4 text-white">
      <p className="mb-3 text-sm font-medium">Project progress</p>

      <div className="flex flex-col gap-3">
        {PROJECTS.map((project) => (
          <div key={project.name}>
            <div className="mb-1 flex justify-between text-xs">
              <span>{project.name}</span>
              <span>{project.percent}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/20">
              <div
                className="h-1.5 rounded-full"
                style={{ width: `${project.percent}%`, backgroundColor: project.color }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}