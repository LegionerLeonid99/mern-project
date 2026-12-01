// Presentation constants shared by the Kanban page and its views.
export const headerButtonClass = 'kanban-button kanban-button-bordered font-semibold';
export const filledButtonClass = 'kanban-primary kanban-filled-button';
export const taskButtonClass = 'kanban-button kanban-button-bordered kanban-dialog-action';
export const retryButtonClass = `${headerButtonClass} items-center px-2.5`;

export const VIEWS = [
  { id: 'board', label: 'Kanban Board', shortcut: 'B' },
  { id: 'calendar', label: 'Calendar', shortcut: 'C' },
  { id: 'milestones', label: 'Milestones', shortcut: 'M' },
];
