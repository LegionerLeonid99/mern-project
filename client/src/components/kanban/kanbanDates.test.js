// Tests calendar labels and date fallbacks without relying on the system locale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DATE_LABEL,
  MONTH_LABEL,
  formatPromptRecordDate,
  formatShortDate,
  milestoneShortDate,
  readableDate,
} from './kanbanDates.js';

// Construct local dates at noon to test the calendar day in any time zone.
const december = new Date(2026, 11, 31, 12);
const january = new Date(2027, 0, 1, 12);

test('the calendar month label rolls over to the new year', () => {
  assert.equal(MONTH_LABEL.format(december), 'December 2026');
  assert.equal(MONTH_LABEL.format(january), 'January 2027');
});

test('the full calendar day label includes the weekday and year', () => {
  assert.equal(DATE_LABEL.format(january), 'Friday, 1 January 2027');
});

test('a milestone date omits the year when it falls in the current year', () => {
  assert.equal(milestoneShortDate(january, new Date(2027, 6, 1, 12)), '1 Jan');
});

test('a milestone date includes the year when it crosses a year boundary', () => {
  assert.equal(milestoneShortDate(january, december), '1 Jan 2027');
});

test('a milestone date includes the current year when explicitly requested', () => {
  assert.equal(milestoneShortDate(january, january, { includeYear: true }), '1 Jan 2027');
});

test('the short date formatter returns no label when the date is missing', () => {
  assert.equal(formatShortDate(), undefined);
});

test('the prompt record date formatter reports an invalid timestamp as unknown', () => {
  assert.equal(formatPromptRecordDate('not-a-date'), 'Unknown date');
});

test('the readable date formatter reports a missing date as unavailable', () => {
  assert.equal(readableDate(), 'Not available');
});

test('the readable date formatter reports an invalid timestamp as unavailable', () => {
  assert.equal(readableDate('not-a-date'), 'Not available');
});
