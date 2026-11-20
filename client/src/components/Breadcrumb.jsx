// client/src/components/Breadcrumb.jsx
// The breadcrumb line shown above a page title, in the same style as the Members pages.
// trail is a list like [{ label: 'Projects', onClick: goBack }, { label: 'Project Kanban' }].
// An item with an onClick is a link-style button. The last item is the page the user is on.

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

export default function Breadcrumb({ trail }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text)]"
    >
      {trail.map((item, index) => {
        const isLast = index === trail.length - 1;
        return (
          // The list never changes while the page is open, so index is safe in the key.
          <span key={`${index}-${item.label}`} className="flex items-center gap-1.5">
            {item.onClick && !isLast ? (
              <button
                type="button"
                onClick={item.onClick}
                className={`min-h-6 underline-offset-[3px] hover:text-[var(--accent)] hover:underline ${focusRing}`}
              >
                {item.label}
              </button>
            ) : (
              <span
                aria-current={isLast ? 'page' : undefined}
                className={isLast ? 'font-medium text-[var(--text-h)]' : ''}
              >
                {item.label}
              </span>
            )}
            {/* The slash is decoration only, so screen readers skip it. */}
            {!isLast && (
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                /
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}