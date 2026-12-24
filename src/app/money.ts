import type { Currency } from '../shared/currency';
import { LIMITS } from '../shared/limits';
import { t } from './i18n';

const swapSeparators = (text: string) => text.replace(/[.,]/g, (char) => (char === ',' ? '.' : ','));

export function parseCents(text: string): number | null {
  let s = text.replace(/[\s€]/g, '');
  if (t.decimal === '.') s = swapSeparators(s);
  if (s.includes(',')) s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', '');
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const cents = Number(m[1] || 0) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= LIMITS.cents ? cents : null;
}

const formats = new Map<string, Intl.NumberFormat>();
export function formatMoney(amount: number, currency: Currency): string {
  const id = `${t.locale} ${currency}`;
  let format = formats.get(id);
  if (!format) formats.set(id, format = new Intl.NumberFormat(t.locale, { style: 'currency', currency }));
  return format.format(amount / 100);
}
export const formatCents = (cents: number) => formatMoney(cents, 'EUR');

export const centsToInput = (cents: number) =>
  (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', t.decimal);
