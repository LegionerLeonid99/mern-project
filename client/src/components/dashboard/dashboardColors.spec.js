// Tests for dashboardColors.js: themed tokens are CSS variables, the progress-bar accents are fixed hex values.
import { DASHBOARD_COLORS } from './dashboardColors';

describe('DASHBOARD_COLORS', () => {
  test('structural tokens use theme CSS variables so they follow light/dark/Vice', () => {
    for (const key of ['textPrimary', 'textMuted', 'accentGreen', 'border', 'accentRed']) {
      expect(DASHBOARD_COLORS[key]).toMatch(/^var\(--/);
    }
  });

  test('progress-bar accents on the always-dark card are fixed hex values', () => {
    for (const key of ['accentBlue', 'accentPurple', 'accentAmber']) {
      expect(DASHBOARD_COLORS[key]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  test('every token is a non-empty string', () => {
    for (const value of Object.values(DASHBOARD_COLORS)) {
      expect(typeof value).toBe('string');
      expect(value.length).toBeGreaterThan(0);
    }
  });
});
