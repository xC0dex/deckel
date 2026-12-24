import { LIMITS } from '../shared/limits';

/** "15", "15,5", "1.234,50" oder "15.50" -> Cent. Ungültig oder 0 -> null. */
export function parseCents(text: string): number | null {
  let s = text.replace(/[\s€]/g, '');
  if (s.includes(',')) s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', '');
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const cents = Number(m[1] || 0) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= LIMITS.cents ? cents : null;
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatCents = (cents: number) => euro.format(cents / 100);

/** Cent als Text für das Eingabefeld: 1500 -> "15", 1550 -> "15,50". */
export const centsToInput = (cents: number) =>
  (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', ',');
