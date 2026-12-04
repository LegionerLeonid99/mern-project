// Tests for utils/formatDate.js: date and date-time formatting, and empty or invalid input.
import { formatDate, formatDateTime } from './formatDate.js';

describe('formatDate', () => {
  test('formats a date as day, short month, year (British order)', () => {
    expect(formatDate('2026-12-03T10:00:00Z')).toBe('3 Dec 2026');
    expect(formatDate(new Date(2026, 0, 9))).toBe('9 Jan 2026');
  });

  test.each([undefined, null, '', 'not a date', NaN])('returns "" for %j', (value) => {
    expect(formatDate(value)).toBe('');
  });
});

describe('formatDateTime', () => {
  test('includes the date and a two-digit time', () => {
    const text = formatDateTime(new Date(2026, 11, 3, 9, 5));
    expect(text).toContain('3 Dec 2026');
    expect(text).toMatch(/09:05/);
  });

  test.each([undefined, null, '', 'not a date'])('returns "" for %j', (value) => {
    expect(formatDateTime(value)).toBe('');
  });
});
