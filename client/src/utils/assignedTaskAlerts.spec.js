// Tests for utils/assignedTaskAlerts.js: the per-account "already seen" set behind the New pill on assigned tasks (seed, open one task, scoping, corrupt storage).
import {
  getSeenAssignedTaskIds,
  seedAssignedTaskBaseline,
  markAssignedTaskOpened,
  getAssignedTasksLastChecked,
} from './assignedTaskAlerts.js';

const EMAIL = 'Ana@Example.com';

describe('assignedTaskAlerts', () => {
  test('returns null before the account has ever been checked', () => {
    expect(getSeenAssignedTaskIds(EMAIL)).toBeNull();
    expect(getAssignedTasksLastChecked(EMAIL)).toBeNull();
  });

  test('seeding stores a de-duplicated id set and a timestamp', () => {
    seedAssignedTaskBaseline(['t1', 't2', 't1'], EMAIL);
    expect(getSeenAssignedTaskIds(EMAIL)).toEqual(new Set(['t1', 't2']));
    expect(getAssignedTasksLastChecked(EMAIL)).toBeInstanceOf(Date);
  });

  test('opening a task adds only that id', () => {
    seedAssignedTaskBaseline(['t1'], EMAIL);
    markAssignedTaskOpened('t2', EMAIL);
    expect(getSeenAssignedTaskIds(EMAIL)).toEqual(new Set(['t1', 't2']));
  });

  test('opening a task on a first visit creates the set', () => {
    markAssignedTaskOpened('t9', EMAIL);
    expect(getSeenAssignedTaskIds(EMAIL)).toEqual(new Set(['t9']));
  });

  test('accounts are scoped by lower-cased email', () => {
    seedAssignedTaskBaseline(['t1'], 'ANA@example.com');
    expect(getSeenAssignedTaskIds('ana@example.com')).toEqual(new Set(['t1']));
    expect(getSeenAssignedTaskIds('other@example.com')).toBeNull();
  });

  test('a missing email uses the shared "anonymous" scope', () => {
    seedAssignedTaskBaseline(['t1'], undefined);
    expect(getSeenAssignedTaskIds('')).toEqual(new Set(['t1']));
  });

  test('a non-array stored value reads as an empty set', () => {
    localStorage.setItem('cm6311_assigned_task_ids_seen_v1:ana@example.com', '"nope"');
    expect(getSeenAssignedTaskIds(EMAIL)).toEqual(new Set());
  });

  test('corrupt JSON reads as null and never throws', () => {
    localStorage.setItem('cm6311_assigned_task_ids_seen_v1:ana@example.com', '{broken');
    expect(getSeenAssignedTaskIds(EMAIL)).toBeNull();
  });
});
