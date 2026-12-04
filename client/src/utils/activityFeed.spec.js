// Tests for utils/activityFeed.js: relative times, the sentence built for each activity verb, the meta line and the short action labels.
// Fake timers pin "now" so the time-ago results are repeatable.
import { timeAgo, initialsFor, activityPhrase, activityMeta, activityActionLabel } from './activityFeed.js';

describe('timeAgo', () => {
  const NOW = new Date('2026-12-03T12:00:00Z').getTime();
  const ago = (ms) => new Date(NOW - ms).toISOString();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  test('returns "recently" when there is no date', () => {
    expect(timeAgo(undefined)).toBe('recently');
    expect(timeAgo(null)).toBe('recently');
  });

  test('returns "just now" under a minute', () => {
    expect(timeAgo(ago(30 * 1000))).toBe('just now');
  });

  test('uses minutes, hours and days', () => {
    expect(timeAgo(ago(5 * 60 * 1000))).toBe('5m ago');
    expect(timeAgo(ago(3 * 3600 * 1000))).toBe('3h ago');
    expect(timeAgo(ago(2 * 86400 * 1000))).toBe('2 days ago');
  });

  test('uses the singular for exactly one day or month', () => {
    expect(timeAgo(ago(86400 * 1000))).toBe('1 day ago');
    expect(timeAgo(ago(30 * 86400 * 1000))).toBe('1 month ago');
  });

  test('uses months after 30 days', () => {
    expect(timeAgo(ago(95 * 86400 * 1000))).toBe('3 months ago');
  });
});

describe('initialsFor', () => {
  test('builds two-letter initials', () => {
    expect(initialsFor('Laura Koki')).toBe('LK');
  });

  test('falls back to "?" for an empty name', () => {
    expect(initialsFor('')).toBe('?');
    expect(initialsFor(undefined)).toBe('?');
  });
});

describe('activityPhrase', () => {
  const base = { actorName: 'Ana', targetTitle: 'Fix bug', detail: 'Done' };

  test('created', () => {
    expect(activityPhrase({ ...base, verb: 'created' })).toEqual({
      actor: 'Ana', text: ' created ', bold: '"Fix bug"', suffix: '',
    });
  });

  test('moved includes the destination stage', () => {
    expect(activityPhrase({ ...base, verb: 'moved', detail: 'In Progress' }).suffix).toBe(' to In Progress');
  });

  test('marked_done', () => {
    expect(activityPhrase({ ...base, verb: 'marked_done' }).suffix).toBe(' Done');
  });

  test('updated_description', () => {
    expect(activityPhrase({ ...base, verb: 'updated_description' }).text).toBe(' updated the description on ');
  });

  test('handed_off to a person', () => {
    const phrase = activityPhrase({ ...base, verb: 'handed_off', detail: 'Ben' });
    expect(phrase.text).toBe(' handed off ');
    expect(phrase.suffix).toBe(' to Ben');
  });

  test('handed_off to Unassigned reads as unassigned', () => {
    const phrase = activityPhrase({ ...base, verb: 'handed_off', detail: 'Unassigned' });
    expect(phrase.text).toBe(' unassigned ');
    expect(phrase.suffix).toBe('');
  });

  test('assigned', () => {
    expect(activityPhrase({ ...base, verb: 'assigned', detail: 'Ben' }).suffix).toBe(' to Ben');
  });

  test('joined_project reads "You accepted" for the accepter', () => {
    const phrase = activityPhrase({ verb: 'joined_project', mine: true, projectName: 'Kardex' });
    expect(phrase).toEqual({ actor: 'You', text: ' accepted the invitation to ', bold: 'Kardex', suffix: '' });
  });

  test('joined_project names the inviter for everyone else', () => {
    const phrase = activityPhrase({
      verb: 'joined_project', mine: false, actorName: 'Ben', inviterName: 'Ana',
      projectName: 'Kardex', detail: 'Observer',
    });
    expect(phrase.actor).toBe('Ana');
    expect(phrase.text).toBe(' added Ben to ');
    expect(phrase.suffix).toBe(' as Observer');
  });

  test('joined_project falls back to "Someone" and omits an empty role', () => {
    const phrase = activityPhrase({ verb: 'joined_project', actorName: 'Ben', projectName: 'Kardex' });
    expect(phrase.actor).toBe('Someone');
    expect(phrase.suffix).toBe('');
  });

  test('uses the email, then "Someone", when there is no actor name', () => {
    expect(activityPhrase({ verb: 'created', actorEmail: 'a@b.com', targetTitle: 'T' }).actor).toBe('a@b.com');
    expect(activityPhrase({ verb: 'created', targetTitle: 'T' }).actor).toBe('Someone');
  });

  test('unknown verbs fall back to a generic "updated"', () => {
    expect(activityPhrase({ ...base, verb: 'something_else' }).text).toBe(' updated ');
  });
});

describe('activityMeta', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  test('task events include the project name', () => {
    const entry = { targetType: 'task', projectName: 'Kardex', createdAt: '2026-12-03T11:00:00Z' };
    expect(activityMeta(entry)).toBe('Kardex · 1h ago');
  });

  test('project events show only the time', () => {
    const entry = { targetType: 'project', projectName: 'Kardex', createdAt: '2026-12-03T11:00:00Z' };
    expect(activityMeta(entry)).toBe('1h ago');
  });
});

describe('activityActionLabel', () => {
  test.each([
    [{ verb: 'created' }, 'Created a task'],
    [{ verb: 'moved' }, 'Moved a task'],
    [{ verb: 'marked_done' }, 'Marked a task as done'],
    [{ verb: 'updated_description' }, "Updated a task's description"],
    [{ verb: 'handed_off', detail: 'Ben' }, 'Handed off a task'],
    [{ verb: 'handed_off', detail: 'Unassigned' }, 'Unassigned a task'],
    [{ verb: 'assigned' }, 'Assigned a task'],
    [{ verb: 'joined_project', mine: true }, 'Accepted a project invitation'],
    [{ verb: 'joined_project', mine: false }, 'Added to a project'],
    [{ verb: 'nope' }, 'Activity'],
  ])('%j -> %s', (entry, label) => {
    expect(activityActionLabel(entry)).toBe(label);
  });
});
