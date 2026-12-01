// Telegram-style "verified email" check badge shown on profile pictures.
// Renders only the badge itself; the parent provides positioning/sizing via
// className (place inside a `relative` container, e.g. an avatar wrapper).
// Accessibility: role="img" + aria-label conveys the status in words, and the
// check icon means state is never signalled by colour alone (WCAG 1.4.1).
// Contrast: dark `--bg` check on `--accent` green passes in both themes
// (white-on-#00684a light, #0f0f10-on-#00ed64 dark).
export default function VerifiedBadge({
  className = '',
  label = 'Verified email address',
}) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`flex items-center justify-center rounded-full bg-[var(--accent)] text-[var(--bg)] ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-[62%] w-[62%]"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>
  );
}
