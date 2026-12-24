import { expect, test } from 'vitest';
import { pickLanguage } from '../../src/app/i18n';

test('Picks the saved language, then the first supported one, then English', () => {
  expect(pickLanguage('de', ['en-US'])).toBe('de');
  expect(pickLanguage(null, ['de-AT', 'en'])).toBe('de');
  expect(pickLanguage(null, ['en-US', 'de'])).toBe('en');
  expect(pickLanguage(null, ['fr', 'DE'])).toBe('de');
  expect(pickLanguage('fr', ['fr'])).toBe('en');
  expect(pickLanguage(null, [])).toBe('en');
});
