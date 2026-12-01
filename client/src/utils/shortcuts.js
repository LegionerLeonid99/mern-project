import {
  DESKTOP_BREAKPOINT_QUERY,
  saveShortcutAria,
  saveShortcutLabel,
  shortcutAria,
  shortcutLabel,
} from './platform.js';

export const OPEN_SHORTCUTS_EVENT = 'kardex:open-shortcuts';
export const SIDEBAR_TOGGLE_EVENT = 'cm6311:sidebartoggle';
export const KANBAN_NEW_TASK_EVENT = 'kanban:new-task';
export const KANBAN_TOGGLE_COLUMNS_EVENT = 'kanban:toggle-all-columns';
export const SHORTCUTS_HINT_SEEN_KEY = 'cm6311_shortcuts_hint_seen';

export function openShortcutsModal() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_EVENT));
}

export const SHORTCUT_GROUPS = [
  {
    id: 'global',
    title: 'Global Navigation',
    description: 'Available across workspace pages whenever no text input or modal is open.',
    shortcuts: [
      {
        id: 'global-search',
        keys: shortcutLabel,
        alternatives: [[shortcutLabel]],
        aria: shortcutAria,
        action: 'Open workspace quick search',
        scope: 'Global',
      },
      {
        id: 'global-help',
        keys: '?',
        alternatives: [['?']],
        aria: 'Shift+/',
        action: 'Open or close Keyboard Shortcuts guide',
        scope: 'Global',
      },
      {
        id: 'global-home',
        keys: '1',
        alternatives: [['1']],
        aria: '1',
        action: 'Navigate to Home Dashboard',
        scope: 'Global',
      },
      {
        id: 'global-projects',
        keys: '2',
        alternatives: [['2']],
        aria: '2',
        action: 'Navigate to Projects',
        scope: 'Global',
      },
      {
        id: 'global-kanban',
        keys: '3',
        alternatives: [['3']],
        aria: '3',
        action: 'Navigate to Kanban Board',
        scope: 'Global',
      },
      {
        id: 'global-tasks',
        keys: '4',
        alternatives: [['4']],
        aria: '4',
        action: 'Navigate to Tasks',
        scope: 'Global',
      },
      {
        id: 'global-preferences',
        keys: 'P',
        alternatives: [['P']],
        aria: 'p',
        action: 'Open Preferences',
        scope: 'Global',
      },
      {
        id: 'global-sidebar',
        keys: '[',
        alternatives: [['[']],
        aria: '[',
        action: 'Toggle sidebar collapse or expand',
        scope: 'Global',
      },
      {
        id: 'global-new-task',
        keys: 'N',
        alternatives: [['N']],
        aria: 'n',
        action: 'Create new Kanban task (or open Kanban board)',
        scope: 'Global / Board',
      },
    ],
  },
  {
    id: 'projects',
    title: 'Projects',
    description: 'Manage your workspace project list faster on the Projects page.',
    shortcuts: [
      {
        id: 'projects-create',
        keys: 'C',
        alternatives: [['C']],
        aria: 'c',
        action: 'Create a New Project',
        scope: 'Projects',
      },
      {
        id: 'projects-search',
        keys: '/',
        alternatives: [['/']],
        aria: '/',
        action: 'Focus project search',
        scope: 'Projects',
      },
      {
        id: 'projects-manage',
        keys: 'M',
        alternatives: [['M']],
        aria: 'm',
        action: 'Toggle Manage Projects mode',
        scope: 'Projects',
      },
      {
        id: 'projects-github',
        keys: 'G',
        alternatives: [['G']],
        aria: 'g',
        action: 'Import GitHub Issues',
        scope: 'Projects',
      },
      {
        id: 'projects-archived',
        keys: 'A',
        alternatives: [['A']],
        aria: 'a',
        action: 'View Archived Projects',
        scope: 'Projects',
      },
      {
        id: 'projects-escape-manage',
        keys: 'Esc',
        alternatives: [['Esc']],
        aria: 'Escape',
        action: 'Exit Manage Projects mode',
        scope: 'Projects',
      },
    ],
  },
  {
    id: 'kanban',
    title: 'Kanban Board',
    description: 'Switch board views, filter tasks, collapse columns, and move focused cards.',
    shortcuts: [
      {
        id: 'kanban-new-task',
        keys: 'N',
        alternatives: [['N']],
        aria: 'n',
        action: 'Add a new task',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-search',
        keys: '/',
        alternatives: [['/']],
        aria: '/',
        action: 'Focus task title search',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-view-board',
        keys: 'B',
        alternatives: [['B']],
        aria: 'b',
        action: 'Switch to Board view',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-view-calendar',
        keys: 'C',
        alternatives: [['C']],
        aria: 'c',
        action: 'Switch to Calendar view',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-view-milestones',
        keys: 'M',
        alternatives: [['M']],
        aria: 'm',
        action: 'Switch to Milestones view',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-filter-mine',
        keys: 'F',
        alternatives: [['F']],
        aria: 'f',
        action: 'Toggle Assigned to me filter',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-filter-overdue',
        keys: 'O',
        alternatives: [['O']],
        aria: 'o',
        action: 'Toggle Overdue filter',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-clear-filters',
        keys: 'X',
        alternatives: [['X']],
        aria: 'x',
        action: 'Clear all active board filters',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-switch-project',
        keys: 'S',
        alternatives: [['S']],
        aria: 's',
        action: 'Open Switch Projects menu',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-colour-key',
        keys: 'K',
        alternatives: [['K']],
        aria: 'k',
        action: 'Toggle Colour key legend',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-toggle-columns',
        keys: 'E',
        alternatives: [['E']],
        aria: 'e',
        action: 'Expand or collapse all columns',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-move-card',
        keys: 'Shift+← / Shift+→',
        alternatives: [['Shift', '←'], ['Shift', '→']],
        aria: 'Shift+ArrowLeft Shift+ArrowRight',
        action: 'Move focused task card left or right one stage',
        scope: 'Kanban Board',
      },
      {
        id: 'kanban-save-modal',
        keys: saveShortcutLabel,
        alternatives: [saveShortcutLabel.split('+')],
        aria: saveShortcutAria,
        action: 'Save or create task inside Task dialog',
        scope: 'Task Modal',
      },
    ],
  },
];

export const ALL_SHORTCUTS = SHORTCUT_GROUPS.flatMap((group) =>
  group.shortcuts.map((shortcut) => ({
    ...shortcut,
    groupId: group.id,
    groupTitle: group.title,
  }))
);

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function isTypingTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tagName = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (TYPING_TAGS.has(tagName)) return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')) {
    return true;
  }
  return false;
}

export function hasOpenModalDialog(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || typeof doc.querySelector !== 'function') return false;
  return Boolean(doc.querySelector('dialog[open]'));
}

export function isInsideOpenPopover(target) {
  if (!target || typeof target.closest !== 'function') return false;
  try {
    return Boolean(target.closest('[popover]:popover-open'));
  } catch {
    return false;
  }
}

export function isDesktopViewport(win = typeof window !== 'undefined' ? window : null) {
  if (!win || typeof win.matchMedia !== 'function') return true;
  return Boolean(win.matchMedia(DESKTOP_BREAKPOINT_QUERY)?.matches);
}

export function canFireSingleKeyShortcut(
  event,
  {
    allowShortcuts = false,
    mobileShortcuts = false,
    isDesktop = isDesktopViewport(),
    allowInsideDialog = false,
    allowShift = false,
    doc,
  } = {}
) {
  if (!event || !allowShortcuts) return false;
  if (!isDesktop && !mobileShortcuts) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (!allowShift && event.shiftKey) return false;
  if (isTypingTarget(event.target)) return false;
  if (isInsideOpenPopover(event.target)) return false;
  if (!allowInsideDialog && hasOpenModalDialog(doc)) return false;
  return true;
}

export function markShortcutsHintSeen(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(SHORTCUTS_HINT_SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function maybeShowShortcutsHint({
  allowShortcuts = false,
  mobileShortcuts = false,
  isDesktop = isDesktopViewport(),
  notifyFn,
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
} = {}) {
  if (!allowShortcuts || (!isDesktop && !mobileShortcuts)) return false;
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    if (storage.getItem(SHORTCUTS_HINT_SEEN_KEY) === '1') {
      return false;
    }
  } catch {
    return false;
  }
  markShortcutsHintSeen(storage);
  notifyFn?.('Tip: Press ? anytime to view keyboard shortcuts for Projects and the Kanban board.', 'info');
  return true;
}
