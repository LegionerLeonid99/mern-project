// Reusable decorative icons for Kanban controls and status indicators.
function KanbanIcon({ size, className, path }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

export function ChevronIcon(props) {
  return <KanbanIcon {...props} path="m6 9 6 6 6-6" />;
}

export function PlusIcon(props) {
  return <KanbanIcon {...props} path="M12 5v14M5 12h14" />;
}

export function CloseIcon(props) {
  return <KanbanIcon {...props} path="m6 6 12 12M18 6 6 18" />;
}

export function WarningIcon(props) {
  return <KanbanIcon {...props} path="m12 3 10 17H2L12 3Zm0 6v4m0 3h.01" />;
}

export function CheckIcon(props) {
  return <KanbanIcon {...props} path="m5 12 4 4L19 6" />;
}
