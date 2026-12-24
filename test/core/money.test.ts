import { expect, test } from 'vitest';
import { centsToInput, formatCents, parseCents } from '../../src/core/money';

test('Beträge lesen', () => {
  const cases = { 15: 1500, '15,5': 1550, '15,50 €': 1550, '15.50': 1550, '1.234,50': 123450, '1.234': 123400, ',5': 50, '15,': 1500, '999.999,99': 99_999_999 };
  for (const [text, cents] of Object.entries(cases)) expect(parseCents(text), text).toBe(cents);
  for (const bad of ['', '0', ',', '-5', 'abc', '1,234', '1,2,3', '99999999', '1000000']) expect(parseCents(bad), bad).toBeNull();
});

test('Beträge fürs Eingabefeld lassen sich wieder lesen', () => {
  for (const cents of [1, 50, 100, 1550, 123450, 99_999_999]) expect(parseCents(centsToInput(cents))).toBe(cents);
  expect(centsToInput(1500)).toBe('15');
  expect(formatCents(123450).replace(/\s/g, ' ')).toBe('1.234,50 €');
});
