import { currencyOf, toEuroCents, type Currency, type Original, type Rates } from '../shared/currency';
import { LIMITS } from '../shared/limits';
import type { Entry, Member } from '../shared/types';
import { t } from './i18n';
import { centsToInput, parseCents } from './money';

export interface Draft {
  amount: string;
  currency: Currency;
  note: string;
  payer: string;
  who: 'all' | ReadonlySet<string>;
}

export const newDraft = (me: string, currency: Currency = 'EUR'): Draft => ({ amount: '', currency, note: '', payer: me, who: 'all' });

export const draftOf = (entry: Entry): Draft => ({
  amount: centsToInput(entry.original?.amount ?? entry.cents), currency: entry.original?.currency ?? 'EUR', note: entry.note, payer: entry.payer, who: new Set(entry.participants),
});

export const packDraft = (draft: Draft) => JSON.stringify({ ...draft, who: draft.who === 'all' ? 'all' : [...draft.who] });
export function unpackDraft(raw: string | null, members: Member[]): Draft | null {
  try {
    const { amount, currency, note, payer, who } = JSON.parse(raw ?? '') as Omit<Draft, 'who'> & { who: 'all' | string[] };
    const known = (id: string) => members.some((m) => m.id === id);
    if (typeof amount !== 'string' || typeof note !== 'string' || !known(payer)) return null;
    return { amount, currency: currencyOf(currency), note, payer, who: who === 'all' ? who : new Set(who.filter(known)) };
  } catch {
    return null;
  }
}

const isIn = (draft: Draft, member: Member) => (draft.who === 'all' ? !member.hidden : draft.who.has(member.id));

export const participantsOf = (draft: Draft, members: Member[]) => members.filter((m) => isIn(draft, m)).map((m) => m.id);

export const choicesFor = (draft: Draft, members: Member[]) =>
  members.filter((m) => !m.hidden || m.id === draft.payer || isIn(draft, m));

export function toggle(draft: Draft, members: Member[], id: string): Draft {
  const who = new Set(participantsOf(draft, members));
  if (!who.delete(id)) who.add(id);
  return { ...draft, who };
}

export const include = (draft: Draft, id: string): Draft =>
  (draft.who === 'all' ? draft : { ...draft, who: new Set([...draft.who, id]) });

export const press = (amount: string, key: string, whole = false) =>
  (key === 'x' ? amount.slice(0, -1) : typed(whole ? key : amount + key, amount));

export function typed(value: string, before: string): string {
  const text = value.replace(/[\s€]/g, '');
  if (/^\d{0,6}([.,]\d{0,2})?$/.test(text)) {
    const amount = text.replace(/[.,]/, t.decimal).replace(/^0+(?=\d)/, '');
    return amount.startsWith(t.decimal) ? `0${amount}` : amount;
  }
  const cents = parseCents(text);
  return cents === null || value.length - before.length < 2 ? before : centsToInput(cents);
}

export const isChanged = (draft: Draft, entry: Entry, members: Member[]) =>
  parseCents(draft.amount) !== (entry.original?.amount ?? entry.cents) || draft.currency !== (entry.original?.currency ?? 'EUR') || draft.note.trim() !== entry.note || draft.payer !== entry.payer
  || participantsOf(draft, members).join() !== entry.participants.join();

export type Missing = 'amount' | 'amount_invalid' | 'rate' | 'who';

export const ratesFor = (rates: Rates, entry: Entry | null): Rates =>
  (entry?.original ? { ...rates, [entry.original.currency]: entry.original.rate } : rates);

export function check(draft: Draft, members: Member[], rates: Rates = {}) {
  const amount = parseCents(draft.amount);
  const { currency } = draft;
  const rate = currency === 'EUR' ? null : rates[currency];
  const original: Original | null = currency !== 'EUR' && amount !== null && rate ? { currency, amount, rate } : null;
  const euro = original ? toEuroCents(original) : currency === 'EUR' ? amount : null;
  const cents = euro !== null && euro > 0 && euro <= LIMITS.cents ? euro : null;
  const participants = participantsOf(draft, members);
  const missing: Missing | null = !draft.amount.trim() ? 'amount' : amount !== null && rate === undefined ? 'rate' : cents === null ? 'amount_invalid' : participants.length === 0 ? 'who' : null;
  return { cents, original, participants, missing };
}
