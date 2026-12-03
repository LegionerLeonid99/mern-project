// Tests for utils/timeAgo.js: the short and long wordings and every boundary (minute, hour,
// day, month). Fake timers pin "now" so the results are repeatable.
import { timeAgo } from './timeAgo.js';

const NOW = new Date('2026-12-03T12:00:00Z').getTime();
const ago = (ms) => new Date(NOW - ms).toISOString();
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('timeAgo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  test('no date reads "recently"', () => {
    expect(timeAgo(undefined)).toBe('recently');
    expect(timeAgo('')).toBe('recently');
    expect(timeAgo(null, { long: true })).toBe('recently');
  });

  test('under a minute is "just now"', () => {
    expect(timeAgo(ago(59 * 1000))).toBe('just now');
  });

  test('short wording by default', () => {
    expect(timeAgo(ago(MIN))).toBe('1m ago');
    expect(timeAgo(ago(59 * MIN))).toBe('59m ago');
    expect(timeAgo(ago(HOUR))).toBe('1h ago');
    expect(timeAgo(ago(23 * HOUR))).toBe('23h ago');
  });

  test('long wording spells out minutes and hours, with singular and plural', () => {
    expect(timeAgo(ago(MIN), { long: true })).toBe('1 minute ago');
    expect(timeAgo(ago(5 * MIN), { long: true })).toBe('5 minutes ago');
    expect(timeAgo(ago(HOUR), { long: true })).toBe('1 hour ago');
    expect(timeAgo(ago(3 * HOUR), { long: true })).toBe('3 hours ago');
  });

  test('days and months are spelled out in both wordings', () => {
    for (const options of [undefined, { long: true }]) {
      expect(timeAgo(ago(DAY), options)).toBe('1 day ago');
      expect(timeAgo(ago(29 * DAY), options)).toBe('29 days ago');
      expect(timeAgo(ago(30 * DAY), options)).toBe('1 month ago');
      expect(timeAgo(ago(95 * DAY), options)).toBe('3 months ago');
    }
  });
});
