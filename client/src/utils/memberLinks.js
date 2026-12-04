// client/src/utils/memberLinks.js
// Deep-links Activity.jsx's avatar ("who did this") into that person's
// member profile on the Members page — the same sessionStorage
// pending-flag handoff taskLinks.js's openTaskOnBoard() uses for "open
// this task on the board", adapted for a profile instead of a task.
//
// Members.jsx isn't a real per-member route (no #memberprofile?id= —
// MemberProfile.jsx is just a local-state sub-view it renders), so there's
// no hash to carry the member id through a plain navigation. sessionStorage
// is the established way this app hands a param across a hash change (see
// kanban_pending_open_task/kanban_pending_open_comment).

import { recordProjectVisit } from './recentProjects';

export const PENDING_OPEN_MEMBER_KEY = 'members_pending_open_profile';

// `member.id` is the member's email (see server/routes/memberRoutes.js's
// formatMember — `id: member.email`), which is exactly what an
// ActivityLog entry's actorEmail/inviterEmail already is, so callers can
// pass either straight through with no translation.
export function openMemberProfile({ memberId, projectId, projectName }) {
  if (!memberId) return;
  try {
    sessionStorage.setItem(PENDING_OPEN_MEMBER_KEY, memberId);
  } catch {
    // ignore storage errors — Members will just load without auto-opening
  }
  if (projectId) {
    // false: this is an incidental project switch to reach the right
    // member list, not a real "viewed this project" visit (same reasoning
    // as openTaskOnBoard's logView: false).
    recordProjectVisit(projectId, projectName, { logView: false });
  }
  window.location.hash = '#members';
}