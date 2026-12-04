// Tests for utils/mentionAlerts.js: the per-account set of opened mention ids (first-visit seed, opening one mention, case-insensitive emails, corrupt storage).
import { getOpenedMentionIds, seedMentionOpenedBaseline, markMentionOpened } from './mentionAlerts.js';

const EMAIL = 'Ana@Example.com';

describe('mentionAlerts', () => {
  test('returns null for an account that has never been checked', () => {
    expect(getOpenedMentionIds(EMAIL)).toBeNull();
  });

  test('returns null when there is no email', () => {
    expect(getOpenedMentionIds('')).toBeNull();
    expect(getOpenedMentionIds(undefined)).toBeNull();
  });

  test('seeds a baseline and de-duplicates the ids', () => {
    seedMentionOpenedBaseline(['a', 'b', 'a'], EMAIL);
    expect(getOpenedMentionIds(EMAIL)).toEqual(new Set(['a', 'b']));
  });

  test('the seed is ignored without an email', () => {
    seedMentionOpenedBaseline(['a'], '');
    expect(localStorage.length).toBe(0);
  });

  test('markMentionOpened adds one id without removing others', () => {
    seedMentionOpenedBaseline(['a'], EMAIL);
    markMentionOpened('b', EMAIL);
    expect(getOpenedMentionIds(EMAIL)).toEqual(new Set(['a', 'b']));
  });

  test('markMentionOpened works on a first-ever visit', () => {
    markMentionOpened('x', EMAIL);
    expect(getOpenedMentionIds(EMAIL)).toEqual(new Set(['x']));
  });

  test('the email is case-insensitive', () => {
    seedMentionOpenedBaseline(['a'], 'ANA@example.COM');
    expect(getOpenedMentionIds('ana@example.com')).toEqual(new Set(['a']));
  });

  test('each account has its own set', () => {
    markMentionOpened('a', 'one@x.com');
    expect(getOpenedMentionIds('two@x.com')).toBeNull();
  });

  test('returns null when the stored value is not an array', () => {
    localStorage.setItem('g10.mentionAlerts.opened.ana@example.com', '{"not":"an array"}');
    expect(getOpenedMentionIds(EMAIL)).toBeNull();
  });

  test('returns null when the stored value is corrupt JSON', () => {
    localStorage.setItem('g10.mentionAlerts.opened.ana@example.com', '{broken');
    expect(getOpenedMentionIds(EMAIL)).toBeNull();
  });
});
