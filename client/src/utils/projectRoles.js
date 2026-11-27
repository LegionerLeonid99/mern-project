// client/src/utils/projectRoles.js
// The roles a person can be invited as, with a short description of each (shown in the role picker).
// The values are the same lowercase names the server saves (see server/utils/projectRoles.js).
// The list is the one on the Members page (Aiysha's). Owner is not here: only the creator is the owner.

export const INVITE_ROLES = [
  { value: 'member', label: 'Member', description: 'Standard contributor. Can create tasks, edit and delete their own tasks, assign tasks and edit deliverable links.' },
  { value: 'observer', label: 'Observer', description: 'View only. Can see the project, its members and its tasks, but cannot change anything.' },
  { value: 'designer', label: 'Designer', description: 'Contributor who works on design. Same permissions as a Member.' },
  { value: 'senior developer', label: 'Senior Developer', description: 'Contributor who handles the harder development work. Same permissions as a Member.' },
  { value: 'junior developer', label: 'Junior Developer', description: 'Contributor who supports development work. Same permissions as a Member.' },
  { value: 'ui designer', label: 'UI Designer', description: 'Contributor who works on the user interface. Same permissions as a Member.' },
  { value: 'tester', label: 'Tester', description: 'Contributor who tests features and reports bugs. Same permissions as a Member.' },
  { value: 'project manager', label: 'Project Manager', description: 'Manages the project. Can edit any task, invite and remove members and edit the project. Only an owner can invite one.' },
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