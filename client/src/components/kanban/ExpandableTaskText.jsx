import { useEffect, useId, useRef, useState } from 'react';

const clampClasses = { 1: 'truncate', 2: 'line-clamp-2', 3: 'line-clamp-3' };

export default function ExpandableTaskText({ as: Tag, label, lines, text, className }) {
  const id = useId();
  const measurement = useRef(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const element = measurement.current;
    const observer = new ResizeObserver(() => {
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
      const needsToggle = element.getBoundingClientRect().height > lineHeight * lines + 1;
      setOverflows(needsToggle);
      if (!needsToggle) setExpanded(false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [lines, text]);

  return (
    <div className="relative min-w-0 [overflow-wrap:anywhere]">
      <div aria-hidden="true" className="pointer-events-none invisible absolute inset-0 overflow-hidden">
        <Tag ref={measurement} className={className}>{text}</Tag>
      </div>
      <Tag id={id} className={`${className} ${overflows ? 'pe-6' : ''} ${expanded ? '' : clampClasses[lines]}`}>
        {text}
      </Tag>
      {overflows && (
        <button
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
          className="absolute -bottom-0.5 end-0 z-[2] inline-flex size-6 items-center justify-center rounded-sm text-[var(--text)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          onClick={() => setExpanded((value) => !value)}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={expanded ? 'rotate-180' : undefined}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
