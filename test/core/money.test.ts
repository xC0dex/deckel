import { beforeEach, expect, test } from 'vitest';
import { setLanguage } from '../../src/app/i18n';
import { centsToInput, formatCents, formatMoney, parseCents } from '../../src/app/money';

beforeEach(() => setLanguage('de'));

test('Parses amounts', () => {
  const cases = { 15: 1500, '15,5': 1550, '15,50 €': 1550, '15.50': 1550, '1.234,50': 123450, '1.234': 123400, ',5': 50, '15,': 1500, '999.999,99': 99_999_999 };
  for (const [text, cents] of Object.entries(cases)) expect(parseCents(text), text).toBe(cents);
  for (const bad of ['', '0', ',', '-5', 'abc', '1,234', '1,2,3', '99999999', '1000000']) expect(parseCents(bad), bad).toBeNull();
});

test('Amounts for the input field can be parsed again', () => {
  for (const cents of [1, 50, 100, 1550, 123450, 99_999_999]) expect(parseCents(centsToInput(cents))).toBe(cents);
  expect(centsToInput(1500)).toBe('15');
  expect(formatCents(123450).replace(/\s/g, ' ')).toBe('1.234,50 €');
});

test('Currencies without decimals take whole amounts, but larger ones', () => {
  expect(parseCents('1.500', 'JPY')).toBe(150000);
  expect(parseCents('1500,00', 'JPY')).toBe(150000);
  expect(parseCents('15,50', 'JPY')).toBeNull();
  expect(parseCents('2500000', 'IDR')).toBe(250_000_000);
  expect(parseCents('2500000', 'USD')).toBeNull();
  expect(parseCents('9999999999', 'IDR')).toBeNull();
  expect(formatMoney(150000, 'JPY').replace(/\s/g, ' ')).toBe('1.500 JPY');
  expect(formatMoney(2550, 'USD').replace(/\s/g, ' ')).toBe('25,50 USD');
});

test('English amounts: point for decimals, comma for thousands', () => {
  setLanguage('en');
  const cases = { 15: 1500, '15.5': 1550, '€15.50': 1550, '15,50': 1550, '1,234.50': 123450, '1,234': 123400, '.5': 50, '999,999.99': 99_999_999 };
  for (const [text, cents] of Object.entries(cases)) expect(parseCents(text), text).toBe(cents);
  for (const bad of ['', '0', '.', '1.234', '1.234,50', '1.2.3', '1000000']) expect(parseCents(bad), bad).toBeNull();
  for (const cents of [1, 50, 100, 1550, 123450, 99_999_999]) expect(parseCents(centsToInput(cents))).toBe(cents);
  expect(formatCents(123450)).toBe('€1,234.50');
  expect(formatMoney(35000, 'DKK').replace(/\s/g, ' ')).toBe('DKK 350.00');
});
