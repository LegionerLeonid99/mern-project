import { useState, useRef, useEffect } from 'react';
import { DASHBOARD_COLORS } from './dashboardColors';

/**
 * "Recent Activity" user story (non-MVP, new). A GitLab-"Follow the
 * latest updates"-style timeline, adapted to Kanban events (task moves,
 * membership changes with roles, comments) rather than Git semantics
 * (commits/pushes) — the wireframe deliberately rewords every item
 * rather than copying GitLab's activity feed verbatim.
 *
 * Sized to match "For you"'s width (flex: 3 1 480px) rather than
 * spanning the full row — an invisible spacer the width of the sidebar
 * is added next to it by the parent (MainContent) so its right edge
 * lines up with "For you"'s instead of stretching across the sidebar's
 * space too.
 *
 * Both filter scopes are fixed at exactly 6 items each so the card's
 * height never changes when "Everyone" is switched to "Just me" —
 * EVERYONE and ME below should always be padded or trimmed to 6 before
 * this ships against a real API; paging past 6 belongs behind
 * "All activity", not in a card that grows.
 */
const EVERYONE = [
  { actor: 'Amira', text: ' moved ', bold: '"Fix login validation bug"', suffix: ' to Review', meta: 'Project Alpha · 2h ago' },
  { actor: 'Jordan', text: ' added you to ', bold: 'Marketing Site Revamp', suffix: ' as Project Manager', meta: '5h ago' },
  { actor: 'Priya', text: ' commented on ', bold: '"Fix chart labels overlapping on phones"', meta: 'Project Alpha · yesterday' },
  { actor: 'Chidi', text: ' created ', bold: '"Write unit tests"', meta: 'Portfolio Site · yesterday' },
  { actor: 'Darwin', text: ' marked ', bold: '"Set up MongoDB connection"', suffix: ' Done', meta: 'CM6311 Group · 2 days ago' },
  { actor: 'Amira', text: ' updated the description on ', bold: '"Review mobile navigation"', meta: 'Marketing Site Revamp · 3 days ago' },
];

const JUST_ME = [
  { actor: 'Amira', text: ' moved ', bold: '"Fix login validation bug"', suffix: ' to Review', meta: 'Project Alpha · 2h ago' },
  { actor: 'Amira', text: ' updated the description on ', bold: '"Review mobile navigation"', meta: 'Marketing Site Revamp · 3 days ago' },
  { actor: 'Amira', text: ' created ', bold: '"Set up design tokens"', meta: 'CM6311 Group · 4 days ago' },
  { actor: 'Amira', text: ' accepted the invitation to ', bold: 'Design Systems Guild', meta: '5 days ago' },
  { actor: 'Amira', text: ' commented on ', bold: '"Build the onboarding checklist"', meta: 'CM6311 Group · 6 days ago' },
  { actor: 'Amira', text: ' marked ', bold: '"Write API documentation"', suffix: ' In Progress', meta: 'Portfolio Site · 1 week ago' },
];

const SCOPE_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'me', label: 'Just me' },
];

/**
 * Custom dropdown replacing a native <select>. A native <select>'s open
 * list and its hover/selected highlight are drawn by the OS, not by
 * CSS — Chrome on Windows always shows its own grey highlight no matter
 * what color rules get written for <option>. Building the list
 * ourselves is the only way the light-green highlight actually shows
 * once it's open, not just on the closed box.
 */
function ActivityScopeDropdown({ scope, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const current = SCOPE_OPTIONS.find((o) => o.value === scope);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter activity by who"
        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: DASHBOARD_COLORS.accentGreen, background: 'rgba(0,104,74,0.1)', border: '1px solid rgba(0,104,74,0.2)', borderRadius: 7, padding: '6px 10px', cursor: 'pointer' }}
      >
        {current.label}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={DASHBOARD_COLORS.accentGreen} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <ul
          role="listbox"
          style={{ position: 'absolute', top: '110%', right: 0, zIndex: 10, margin: 0, padding: 4, listStyle: 'none', background: '#fff', border: `1px solid ${DASHBOARD_COLORS.border}`, borderRadius: 8, boxShadow: '0 4px 12px rgba(0,30,43,0.1)', minWidth: 120 }}
        >
          {SCOPE_OPTIONS.map((opt) => (
            <li
              key={opt.value}
              role="option"
              aria-selected={opt.value === scope}
              onClick={() => { onChange(opt.value); setOpen(false); }}
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                padding: '7px 10px',
                borderRadius: 5,
                cursor: 'pointer',
                color: opt.value === scope ? DASHBOARD_COLORS.accentGreen : DASHBOARD_COLORS.textMuted,
                background: opt.value === scope ? 'rgba(0,104,74,0.1)' : 'transparent',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,104,74,0.1)'; e.currentTarget.style.color = DASHBOARD_COLORS.accentGreen; }}
              onMouseLeave={(e) => {
                if (opt.value !== scope) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = DASHBOARD_COLORS.textMuted; }
              }}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RecentActivity({ onSeeAllClick }) {
  const [scope, setScope] = useState('everyone');
  const items = scope === 'everyone' ? EVERYONE : JUST_ME;

  return (
    <section aria-label="Recent activity" style={{ flex: '3 1 480px', minWidth: 0, background: '#fff', border: `1px solid ${DASHBOARD_COLORS.border}`, borderTop: `3px solid ${DASHBOARD_COLORS.accentGreen}`, borderRadius: 10, padding: '20px 20px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: DASHBOARD_COLORS.textPrimary }}>Recent activity</h2>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: DASHBOARD_COLORS.textFaint }}>What's happening across your projects</p>
        </div>
        <ActivityScopeDropdown scope={scope} onChange={setScope} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {items.map((item, index) => (
          <div key={index} style={{ display: 'flex', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: DASHBOARD_COLORS.accentGreen, marginTop: 5, flex: 'none' }} />
              {/* No connector line under the last row — nothing below it to connect to. */}
              {index < items.length - 1 && (
                <span style={{ flex: 1, width: 1, background: DASHBOARD_COLORS.border, marginTop: 2 }} />
              )}
            </div>
            <div style={{ paddingBottom: 18, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 13.5, color: DASHBOARD_COLORS.textPrimary, lineHeight: 1.4 }}>
                <span style={{ fontWeight: 700 }}>{item.actor}</span>
                {item.text}
                {item.bold && <span style={{ fontWeight: 700 }}>{item.bold}</span>}
                {item.suffix}
              </p>
              <p style={{ margin: '3px 0 0', fontSize: 12, color: DASHBOARD_COLORS.textFaint }}>{item.meta}</p>
            </div>
          </div>
        ))}
      </div>

      <a
        href="#tasksitems"
        aria-label="See all activity"
        onClick={onSeeAllClick}
        style={{ display: 'block', marginTop: 20, fontSize: 12.5, fontWeight: 700, color: DASHBOARD_COLORS.accentGreen }}
      >
        All activity →
      </a>
    </section>
  );
}