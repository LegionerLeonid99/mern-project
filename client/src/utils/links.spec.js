// Tests for utils/taskLinks.js and utils/memberLinks.js: the "open this task / member after
// navigating" hand-off (a flag in sessionStorage, the project selected, then the page change).
import { PENDING_OPEN_COMMENT_KEY, PENDING_OPEN_TASK_KEY, openTaskOnBoard } from './taskLinks.js';
import { PENDING_OPEN_MEMBER_KEY, openMemberProfile } from './memberLinks.js';
import { recordProjectVisit } from './recentProjects.js';

vi.mock('./recentProjects.js', () => ({ recordProjectVisit: vi.fn() }));
vi.mock('./recentProjects', () => ({ recordProjectVisit: vi.fn() }));

describe('openTaskOnBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#home';
  });

  test('remembers the task, selects its project quietly and opens the board', () => {
    openTaskOnBoard({ id: 't1', projectId: 'p1', projectName: 'Kardex' });
    expect(sessionStorage.getItem(PENDING_OPEN_TASK_KEY)).toBe('t1');
    expect(sessionStorage.getItem(PENDING_OPEN_COMMENT_KEY)).toBeNull();
    expect(recordProjectVisit).toHaveBeenCalledWith('p1', 'Kardex', { logView: false });
    expect(window.location.hash).toBe('#kanban');
  });

  test('also remembers a comment to scroll to', () => {
    openTaskOnBoard({ id: 't1', commentId: 'c9' });
    expect(sessionStorage.getItem(PENDING_OPEN_COMMENT_KEY)).toBe('c9');
  });

  test('without a project it just opens the board', () => {
    openTaskOnBoard({ id: 't1' });
    expect(recordProjectVisit).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#kanban');
  });

  test('does nothing without a task id', () => {
    openTaskOnBoard(null);
    openTaskOnBoard({});
    expect(window.location.hash).toBe('#home');
    expect(sessionStorage.getItem(PENDING_OPEN_TASK_KEY)).toBeNull();
  });

  test('still navigates when the browser storage is unavailable', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    openTaskOnBoard({ id: 't1' });
    spy.mockRestore();
    expect(window.location.hash).toBe('#kanban');
  });
});

describe('openMemberProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#home';
  });

  test('remembers the member, selects the project quietly and opens Members', () => {
    openMemberProfile({ memberId: 'ana@example.com', projectId: 'p1', projectName: 'Kardex' });
    expect(sessionStorage.getItem(PENDING_OPEN_MEMBER_KEY)).toBe('ana@example.com');
    expect(recordProjectVisit).toHaveBeenCalledWith('p1', 'Kardex', { logView: false });
    expect(window.location.hash).toBe('#members');
  });

  test('without a project id it does not change project', () => {
    openMemberProfile({ memberId: 'ana@example.com' });
    expect(recordProjectVisit).not.toHaveBeenCalled();
  });

  test('does nothing without a member id', () => {
    openMemberProfile({ projectId: 'p1' });
    expect(window.location.hash).toBe('#home');
    expect(sessionStorage.getItem(PENDING_OPEN_MEMBER_KEY)).toBeNull();
  });
});
