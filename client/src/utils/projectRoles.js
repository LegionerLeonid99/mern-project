// client/src/utils/projectRoles.js
// The roles a person can be invited as, with a short description of each (shown in the role picker).
// The values are the same lowercase names the server saves (see server/utils/projectRoles.js).
// The descriptions are the same as the ones on the Members page (Aiysha's, in InviteMemberModal). Owner is not here: only the creator is the owner.

export const INVITE_ROLES = [
  { value: 'member', label: 'Member', description: 'Standard project member.' },
  { value: 'observer', label: 'Observer', description: 'Views project information.' },
  { value: 'designer', label: 'Designer', description: 'Works on project design tasks.' },
  { value: 'senior developer', label: 'Senior Developer', description: 'Handles advanced development tasks.' },
  { value: 'junior developer', label: 'Junior Developer', description: 'Supports project development tasks.' },
  { value: 'ui designer', label: 'UI Designer', description: 'Works on the user interface.' },
  { value: 'tester', label: 'Tester', description: 'Tests features and reports issues.' },
  { value: 'project manager', label: 'Project Manager', description: 'Manages project activities and members.' },
];

// The roles the person is allowed to give out. Only an owner can invite a Project Manager.
export function rolesFor(currentUserRole) {
  return currentUserRole === 'owner' ? INVITE_ROLES : INVITE_ROLES.filter((role) => role.value !== 'project manager');
}

// The readable name of a saved role. Roles that are not in the list (like the old "developer") are just capitalised.
export function roleLabel(value) {
  return INVITE_ROLES.find((role) => role.value === value)?.label
    || String(value || '').replace(/\b\w/g, (letter) => letter.toUpperCase());
}