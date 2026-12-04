// Tests for utils/deadline.js: valid dates, the deadline state of a task (done, none, overdue,
// today, soon, later) and the label shown for each. A fixed "now" keeps the results repeatable.
import { dateParts, deadlineState, getDeadline } from './deadline.js';

const NOW = new Date(2026, 11, 15); // 15 Dec 2026

describe('dateParts', () => {
  test('splits a valid YYYY-MM-DD date', () => {
    const parts = dateParts('2026-12-31');
    expect(parts).toMatchObject({ year: 2026, month: 12, day: 31 });
    expect(parts.date).toBeInstanceOf(Date);
  });

  test.each([undefined, null, '', '2026-1-5', '31/12/2026', 'not a date', '2026-12-31T10:00'])(
    'rejects %j',
    (value) => expect(dateParts(value)).toBeNull(),
  );

  test('rejects dates that do not exist', () => {
    expect(dateParts('2026-02-30')).toBeNull();
    expect(dateParts('2026-13-01')).toBeNull();
    expect(dateParts('2026-00-10')).toBeNull();
  });

  test('accepts 29 February only in a leap year', () => {
    expect(dateParts('2028-02-29')).not.toBeNull();
    expect(dateParts('2026-02-29')).toBeNull();
  });
});

describe('deadlineState', () => {
  const state = (dueDate, status = 'todo') => deadlineState({ status, dueDate }, NOW);

  test('a finished task is "done" whatever its date', () => {
    expect(state('2020-01-01', 'done')).toBe('done');
    expect(state(undefined, 'done')).toBe('done');
  });

  test('no valid date means "none"', () => {
    expect(state(undefined)).toBe('none');
    expect(state('garbage')).toBe('none');
  });

  test('yesterday is overdue and today is "today"', () => {
    expect(state('2026-12-14')).toBe('overdue');
    expect(state('2026-12-15')).toBe('today');
  });

  test('1 to 3 days away is "soon", further is "later"', () => {
    expect(state('2026-12-16')).toBe('soon');
    expect(state('2026-12-18')).toBe('soon');
    expect(state('2026-12-19')).toBe('later');
  });

  test('works across a month and year boundary', () => {
    expect(deadlineState({ status: 'todo', dueDate: '2027-01-01' }, new Date(2026, 11, 31))).toBe('soon');
    expect(deadlineState({ status: 'todo', dueDate: '2026-12-31' }, new Date(2027, 0, 1))).toBe('overdue');
  });

  test('uses the real current date when none is given', () => {
    expect(deadlineState({ status: 'todo', dueDate: '2000-01-01' })).toBe('overdue');
  });
});

describe('getDeadline', () => {
  const label = (dueDate, status = 'todo') => getDeadline({ status, dueDate }, NOW).label;

  test('describes each state', () => {
    expect(label('2026-12-14')).toMatch(/^Overdue · /);
    expect(label('2026-12-15')).toMatch(/^Due today · /);
    expect(label('2026-12-17')).toMatch(/^Due soon · /);
    expect(label('2027-03-01')).toMatch(/^Due · /);
    expect(label(undefined)).toBe('No due date');
  });

  test('a finished task says completed, with or without a date', () => {
    expect(label('2026-12-14', 'done')).toMatch(/^Completed · Due /);
    expect(label(undefined, 'done')).toBe('Completed · No due date');
  });

  test('urgent states get a tint so they stand out', () => {
    const tint = (dueDate) => getDeadline({ status: 'todo', dueDate }, NOW).tint;
    expect(tint('2026-12-14')).toContain('overdue');
    expect(tint('2026-12-15')).toContain('warning');
    expect(tint('2026-12-17')).toContain('warning');
    expect(tint('2027-03-01')).toBe('bg-surface-card');
    expect(tint(undefined)).toBe('bg-surface-card');
  });
});
