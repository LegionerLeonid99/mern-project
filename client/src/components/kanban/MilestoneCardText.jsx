import { useEffect, useId, useRef, useState } from 'react';

export default function MilestoneCardText({ label, text }) {
  const id = useId();
  const textRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    if (expanded) return;

    const paragraph = textRef.current;
    const measure = () => setOverflows(paragraph.scrollHeight > paragraph.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [expanded, label, text]);

  return (
    <div className="relative mt-1.5 min-w-0 text-xs font-normal text-[var(--text-h)]">
      <p
        id={id}
        ref={textRef}
        className={`pe-6 [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-2'}`}
      >
        <span className="font-medium">{label}</span>{' '}
        {text}
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
          className="absolute -bottom-1 end-0 inline-flex size-6 items-center justify-center rounded-sm text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          onClick={() => setExpanded((value) => !value)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={expanded ? 'shrink-0 rotate-180' : 'shrink-0'}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
