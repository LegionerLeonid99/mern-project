// Tests for utils/useKanbanShortcuts.js: the Kanban board's single-key shortcuts (B, C, M,
// /, F, O, X, S, K, E), the guards that stop them firing (settings, typing, modifier keys,
// milestones view), the "new task" event, the one-time tip, and the pending-new-task flag.
import { act, fireEvent, renderHook } from '@testing-library/react';
import useKanbanShortcuts, { consumePendingNewTaskShortcut } from './useKanbanShortcuts.js';
import { EMPTY_FILTERS } from './kanban.js';
import { KANBAN_NEW_TASK_EVENT, KANBAN_TOGGLE_COLUMNS_EVENT } from './shortcuts.js';

function capture(name) {
  const events = [];
  const listener = (event) => events.push(event.detail);
  window.addEventListener(name, listener);
  return { events, stop: () => window.removeEventListener(name, listener) };
}

function setup(over = {}) {
  const props = {
    allowShortcuts: true,
    mobileShortcuts: true, // jsdom has no desktop viewport, so let the shortcuts run on "mobile"
    boardReady: true,
    canCreateTasks: true,
    canSwitchProjects: true,
    createTask: vi.fn(),
    currentUserEmail: 'ana@example.com',
    filters: { ...EMPTY_FILTERS },
    lock: { current: false },
    projectId: 'p1',
    selectView: vi.fn(),
    setFilters: vi.fn(),
    view: 'board',
    ...over,
  };
  const hook = renderHook((p) => useKanbanShortcuts(p), { initialProps: props });
  return { props, ...hook };
}

const press = (key, init = {}, target = document.body) => fireEvent.keyDown(target, { key, ...init });

// jsdom reports every element as having no layout, so pretend this one is on screen.
function visible(element) {
  element.getClientRects = () => [{}];
  return element;
}

describe('view shortcuts', () => {
  test.each([
    ['b', 'board'],
    ['c', 'calendar'],
    ['m', 'milestones'],
  ])('%s switches to the %s view', (key, view) => {
    const { props } = setup();
    press(key);
    expect(props.selectView).toHaveBeenCalledWith(view);
  });

  test('capital letters work too', () => {
    const { props } = setup();
    press('B');
    expect(props.selectView).toHaveBeenCalledWith('board');
  });
});

describe('guards', () => {
  test('nothing happens when shortcuts are turned off', () => {
    const { props } = setup({ allowShortcuts: false });
    press('b');
    expect(props.selectView).not.toHaveBeenCalled();
  });

  test('nothing happens before the board has loaded', () => {
    const { props } = setup({ boardReady: false });
    press('b');
    expect(props.selectView).not.toHaveBeenCalled();
  });

  test('nothing happens while typing in a field', () => {
    const { props } = setup();
    const input = document.body.appendChild(document.createElement('input'));
    press('b', {}, input);
    input.remove();
    expect(props.selectView).not.toHaveBeenCalled();
  });

  test('keys held with Ctrl, Alt or Meta are left to the browser', () => {
    const { props } = setup();
    press('b', { ctrlKey: true });
    press('b', { altKey: true });
    press('b', { metaKey: true });
    expect(props.selectView).not.toHaveBeenCalled();
  });

  test('the milestones view only keeps the view switches', () => {
    const { props } = setup({ view: 'milestones' });
    press('/');
    press('f');
    press('o');
    press('x');
    press('k');
    press('e');
    expect(props.setFilters).not.toHaveBeenCalled();
    press('b');
    expect(props.selectView).toHaveBeenCalledWith('board');
  });
});

describe('search, filters and board shortcuts', () => {
  test('"/" focuses the visible search box', () => {
    const { result } = setup();
    const search = visible(document.body.appendChild(document.createElement('input')));
    result.current.taskSearchRef.current = search;
    press('/');
    expect(search).toHaveFocus();
    search.remove();
  });

  test('"/" falls back to the mobile search box when the first is hidden', () => {
    const { result } = setup();
    const hidden = document.body.appendChild(document.createElement('input'));
    const mobile = visible(document.body.appendChild(document.createElement('input')));
    result.current.taskSearchRef.current = hidden;
    result.current.mobileTaskSearchRef.current = mobile;
    press('/');
    expect(mobile).toHaveFocus();
    hidden.remove();
    mobile.remove();
  });

  test('"f" toggles "assigned to me" and says so', () => {
    const toasts = capture('kardex:toast');
    const { props, rerender } = setup();
    press('f');
    const update = props.setFilters.mock.calls[0][0];
    expect(update({ ...EMPTY_FILTERS })).toMatchObject({ assignee: 'ana@example.com' });
    expect(toasts.events.at(-1).message).toBe('Filtered to tasks assigned to you.');

    rerender({ ...props, filters: { ...EMPTY_FILTERS, assignee: 'ana@example.com' } });
    press('f');
    toasts.stop();
    expect(props.setFilters.mock.calls[1][0]({ assignee: 'ana@example.com' }).assignee).toBe('*');
    expect(toasts.events.at(-1).message).toBe('Showing all assignees.');
  });

  test('"f" does nothing when nobody is signed in', () => {
    const { props } = setup({ currentUserEmail: '' });
    press('f');
    expect(props.setFilters).not.toHaveBeenCalled();
  });

  test('"o" toggles the overdue filter', () => {
    const toasts = capture('kardex:toast');
    const { props, rerender } = setup();
    press('o');
    expect(props.setFilters.mock.calls[0][0]({ due: 'all' }).due).toBe('overdue');
    rerender({ ...props, filters: { ...EMPTY_FILTERS, due: 'overdue' } });
    press('o');
    toasts.stop();
    expect(props.setFilters.mock.calls[1][0]({ due: 'overdue' }).due).toBe('all');
    const messages = toasts.events.map((e) => e.message);
    expect(messages).toContain('Filtered to overdue tasks.');
    expect(messages).toContain('Showing all due dates.');
  });

  test('"x" clears filters, but only when some are on', () => {
    const { props, rerender } = setup();
    press('x');
    expect(props.setFilters).not.toHaveBeenCalled();
    rerender({ ...props, filters: { ...EMPTY_FILTERS, type: 'bug' } });
    press('x');
    expect(props.setFilters).toHaveBeenCalledWith(EMPTY_FILTERS);
  });

  test('"s" opens the project switcher when switching is allowed', () => {
    const { result, props, rerender } = setup();
    const button = visible(document.body.appendChild(document.createElement('button')));
    const click = vi.fn();
    button.addEventListener('click', click);
    result.current.projectSwitcherBtnRef.current = button;
    press('s');
    expect(click).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
    rerender({ ...props, canSwitchProjects: false });
    press('s');
    expect(click).toHaveBeenCalledTimes(1);
    button.remove();
  });

  test('"k" opens the colour key on the board only', () => {
    const { result, props, rerender } = setup();
    const button = document.body.appendChild(document.createElement('button'));
    const click = vi.fn();
    button.addEventListener('click', click);
    result.current.colourKeyBtnRef.current = button;
    press('k');
    expect(click).toHaveBeenCalledTimes(1);
    rerender({ ...props, view: 'calendar' });
    press('k');
    expect(click).toHaveBeenCalledTimes(1);
    button.remove();
  });

  test('"e" asks the board to expand or collapse its columns', () => {
    const toggles = capture(KANBAN_TOGGLE_COLUMNS_EVENT);
    setup();
    press('e');
    toggles.stop();
    expect(toggles.events).toEqual([{ projectId: 'p1' }]);
  });

  test('shortcuts stop when the component is removed', () => {
    const { props, unmount } = setup();
    unmount();
    press('b');
    expect(props.selectView).not.toHaveBeenCalled();
  });
});

describe('the "new task" shortcut', () => {
  const fire = () =>
    act(() => {
      window.dispatchEvent(new Event(KANBAN_NEW_TASK_EVENT));
    });

  test('opens the new task form', () => {
    const { props } = setup();
    fire();
    expect(props.createTask).toHaveBeenCalledTimes(1);
  });

  test('from the milestones view it goes back to the board first', () => {
    const { props } = setup({ view: 'milestones' });
    fire();
    expect(props.selectView).toHaveBeenCalledWith('board');
    expect(props.createTask).toHaveBeenCalled();
  });

  test('a read-only member is told why nothing happened', () => {
    const toasts = capture('kardex:toast');
    const { props } = setup({ canCreateTasks: false });
    fire();
    toasts.stop();
    expect(props.createTask).not.toHaveBeenCalled();
    expect(toasts.events.at(-1).message).toBe('You have read-only access on this board.');
  });

  test('is ignored while the board is loading or a save is running', () => {
    const loading = setup({ boardReady: false });
    fire();
    expect(loading.props.createTask).not.toHaveBeenCalled();
    const saving = setup({ lock: { current: true } });
    fire();
    expect(saving.props.createTask).not.toHaveBeenCalled();
  });
});

describe('helpers', () => {
  test('the pending new-task flag is read once, then cleared', () => {
    expect(consumePendingNewTaskShortcut()).toBe(false);
    sessionStorage.setItem('kanban_pending_new_task', '1');
    expect(consumePendingNewTaskShortcut()).toBe(true);
    expect(sessionStorage.getItem('kanban_pending_new_task')).toBeNull();
    expect(consumePendingNewTaskShortcut()).toBe(false);
  });

  test('the "press ? for shortcuts" tip is shown once', () => {
    const toasts = capture('kardex:toast');
    setup();
    setup();
    toasts.stop();
    expect(toasts.events.filter((e) => e.message.startsWith('Tip: Press ?'))).toHaveLength(1);
  });

  test('no tip when shortcuts are off', () => {
    const toasts = capture('kardex:toast');
    setup({ allowShortcuts: false });
    toasts.stop();
    expect(toasts.events).toEqual([]);
  });
});
