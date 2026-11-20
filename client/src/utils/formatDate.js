// client/src/utils/formatDate.js
// Turns a saved date into something like "12 Nov 2026".

export function formatDate(date) {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Same, but with the time as well, like "12 Nov 2026, 14:35". Used for "Last visited" and "Archived".
export function formatDateTime(date) {
  return new Date(date).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}