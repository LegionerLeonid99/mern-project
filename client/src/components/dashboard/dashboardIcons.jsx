/**
 * Icons copied 1:1 from the SVG paths in the Main.dc.html wireframe —
 * not an icon library and not emoji. Emoji render with their own fixed
 * colours (a yellow bell, an orange triangle) no matter what CSS is
 * applied, which clashed with the app's deliberately muted palette, so
 * these are plain SVGs that take colour as a prop instead.
 *
 * Each accepts size/color/strokeWidth because the wireframe reuses the
 * same icon at slightly different sizes depending on where it sits
 * (14px in stat cards, 15px in task rows, 16px in the invitations bar).
 */

/** Checklist/clipboard-check — used for "My tasks" and task rows. */
export function CheckListIcon({ size = 14, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  );
}

/** Clock — used for "Due this week". */
export function ClockIcon({ size = 14, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  );
}

/**
 * Warning triangle — used for "Overdue". Note this icon itself still
 * renders in the same green as the others (see Main.dc.html); only the
 * stat's number colour and the pill colour carry the "attention"
 * signal, so the icon stays visually consistent with the rest of the row.
 */
export function WarningIcon({ size = 14, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

/** Folder — used for "Active projects". */
export function FolderIcon({ size = 14, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </svg>
  );
}

/** Bell — used on the invitations bar. */
export function BellIcon({ size = 16, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/** Plus — used inside the "New task" button. */
export function PlusIcon({ size = 14, color = 'var(--bg)', strokeWidth = 2.4, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Speech bubble — used for comments/mentions/replies in the "For you" feed. */
export function MessageIcon({ size = 15, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

/** Refresh/cycle arrows — used for "Recently updated" rows. */
export function RefreshIcon({ size = 15, color = 'var(--accent)', strokeWidth = 2.2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

/** Calendar — used on the Upcoming card's header. */
export function CalendarIcon({ size = 15, color = 'var(--text)', strokeWidth = 2, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} aria-hidden="true" {...rest}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}