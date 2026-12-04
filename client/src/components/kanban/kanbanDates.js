// Date formatters shared by Kanban views and dialogs.
export const DATE_LABEL = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });
export const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

const shortDateOptions = { year: 'numeric', month: 'short', day: 'numeric' };

export function formatShortDate(date) {
  return date?.toLocaleDateString(undefined, shortDateOptions);
}

export function milestoneShortDate(date, now, { includeYear = false } = {}) {
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: includeYear || date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatPromptRecordDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? 'Unknown date'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
}

export function readableDate(value) {
  if (!value) return 'Not available';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  // Parse a date key as a local day so western time zones do not show the previous date.
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return 'Not available';

  return date.toLocaleString(undefined, {
    ...shortDateOptions,
    ...(!dateOnly && {
      hour: '2-digit',
      minute: '2-digit',
    }),
  });
}
