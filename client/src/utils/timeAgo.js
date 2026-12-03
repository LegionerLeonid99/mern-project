// One relative-time helper for the whole app ("just now", "5m ago", "3 days ago").
// Short wording ("5m ago", "2h ago") is the default; { long: true } spells it out
// ("5 minutes ago", "2 hours ago"). Days and months are always spelled out.
export function timeAgo(isoDate, { long = false } = {}) {
  if (!isoDate) return 'recently';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diffMs / 60000);
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return long ? plural(minutes, 'minute') : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return long ? plural(hours, 'hour') : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return plural(days, 'day');
  return plural(Math.floor(days / 30), 'month');
}
