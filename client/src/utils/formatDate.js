// client/src/utils/formatDate.js
// Turns a saved date into something like "12 Nov 2026".

function toValidDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(date) {
  const parsed = toValidDate(date);
  if (!parsed) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Same, but with the time as well, like "12 Nov 2026, 14:35". Used for "Last visited" and "Archived".
export function formatDateTime(date) {
  const parsed = toValidDate(date);
  if (!parsed) return '';
  return parsed.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}