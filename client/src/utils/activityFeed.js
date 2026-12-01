// Shared phrase-building for the dashboard's "Recent activity" card
// (RecentActivity.jsx) and the full #activity page (Activity.jsx) — both
// render the same GET /api/dashboard/activity entries, just in different
// layouts, so the "what does this entry actually say" logic lives here
// once rather than twice.
//
// An entry's own `mine` flag (set server-side: entry.actorEmail === the
// signed-in user) already tells the "Everyone"/"Just me" scope toggle
// which rows to show. The one place display wording depends on who's
// looking is 'joined_project': the accepter's own feed reads "You
// accepted the invitation to X", but everyone else's feed reads
// "<inviter> added <accepter> to X as <role>" — see dashboardRoutes.js's
// comment on why both actorEmail/actorName (the accepter) and
// inviterEmail/inviterName (the project owner) are stored.

import { initialsFor as baseInitialsFor } from './assignees.js';

export function timeAgo(isoDate) {
  if (!isoDate) return 'recently';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

export function initialsFor(name) {
  return baseInitialsFor(name, '?');
}

// { actor, text, bold, suffix } — the single-sentence inline phrase style
// RecentActivity.jsx's rows use (actor bolded, then plain text, then the
// target bolded, then a plain suffix).
export function activityPhrase(entry) {
  const name = entry.actorName || entry.actorEmail || 'Someone';
  switch (entry.verb) {
    case 'created':
      return { actor: name, text: ' created ', bold: `"${entry.targetTitle}"`, suffix: '' };
    case 'moved':
      return { actor: name, text: ' moved ', bold: `"${entry.targetTitle}"`, suffix: ` to ${entry.detail}` };
    case 'marked_done':
      return { actor: name, text: ' marked ', bold: `"${entry.targetTitle}"`, suffix: ' Done' };
    case 'updated_description':
      return { actor: name, text: ' updated the description on ', bold: `"${entry.targetTitle}"`, suffix: '' };
    case 'handed_off':
      if (entry.detail === 'Unassigned') {
        return { actor: name, text: ' unassigned ', bold: `"${entry.targetTitle}"`, suffix: '' };
      }
      return {
        actor: name,
        text: ' handed off ',
        bold: `"${entry.targetTitle}"`,
        suffix: ` to ${entry.detail}`,
      };
    case 'assigned':
      return { actor: name, text: ' assigned ', bold: `"${entry.targetTitle}"`, suffix: ` to ${entry.detail}` };
    case 'joined_project':
      if (entry.mine) {
        return { actor: 'You', text: ' accepted the invitation to ', bold: entry.projectName, suffix: '' };
      }
      return {
        actor: entry.inviterName || 'Someone',
        text: ` added ${name} to `,
        bold: entry.projectName,
        suffix: entry.detail ? ` as ${entry.detail}` : '',
      };
    default:
      return { actor: name, text: ' updated ', bold: entry.targetTitle, suffix: '' };
  }
}

// The meta/timestamp line under the phrase — task events are
// "<project> · <time ago>", membership events are just "<time ago>" since
// the project name is already the bolded part of the sentence itself.
export function activityMeta(entry) {
  const ago = timeAgo(entry.createdAt);
  return entry.targetType === 'project' ? ago : `${entry.projectName} · ${ago}`;
}

// A short category label for Activity.jsx's lighter second line (the
// inline phrase above already says who/what/where in full, so this is
// just a plain-English label for the kind of thing that happened).
export function activityActionLabel(entry) {
  switch (entry.verb) {
    case 'created':
      return 'Created a task';
    case 'moved':
      return 'Moved a task';
    case 'marked_done':
      return 'Marked a task as done';
    case 'updated_description':
      return "Updated a task's description";
    case 'handed_off':
      return entry.detail === 'Unassigned' ? 'Unassigned a task' : 'Handed off a task';
    case 'assigned':
      return 'Assigned a task';
    case 'joined_project':
      return entry.mine ? 'Accepted a project invitation' : 'Added to a project';
    default:
      return 'Activity';
  }
}