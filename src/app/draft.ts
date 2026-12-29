import { currencyOf, FOREIGN_CODES, isForeign, isWhole, toEuroCents, type Currency, type Foreign, type Original, type Rates } from '../shared/currency';
import { LIMITS } from '../shared/limits';
import type { Entry, Member } from '../shared/types';
import { t } from './i18n';
import { centsToInput, parseCents } from './money';

export interface Draft {
  amount: string;
  currency: Currency;
  fee: string | null;
  note: string;
  payer: string;
  who: 'all' | ReadonlySet<string>;
}

export const newDraft = (me: string, currency: Currency = 'EUR'): Draft => ({ amount: '', currency, fee: null, note: '', payer: me, who: 'all' });

const feeText = ({ fee }: Original) => (fee ? centsToInput(fee) : '');
const parseFee = (fee: string | null) => parseCents(fee ?? '') ?? undefined;

export const draftOf = (entry: Entry): Draft => ({
  amount: centsToInput(entry.original?.amount ?? entry.cents), currency: entry.original?.currency ?? 'EUR', fee: entry.original ? feeText(entry.original) : null,
  note: entry.note, payer: entry.payer, who: new Set(entry.participants),
});

export const packDraft = (draft: Draft) => JSON.stringify({ ...draft, who: draft.who === 'all' ? 'all' : [...draft.who] });
export function unpackDraft(raw: string | null, members: Member[]): Draft | null {
  try {
    const { amount, currency, fee, note, payer, who } = JSON.parse(raw ?? '') as Omit<Draft, 'who'> & { who: 'all' | string[] };
    const known = (id: string) => members.some((m) => m.id === id);
    if (typeof amount !== 'string' || typeof note !== 'string' || !known(payer)) return null;
    return { amount, currency: currencyOf(currency), fee: typeof fee === 'string' ? fee : null, note, payer, who: who === 'all' ? who : new Set(who.filter(known)) };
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

export const press = (amount: string, key: string, replace = false, currency: Currency = 'EUR') =>
  (key === 'x' ? amount.slice(0, -1) : typed(replace ? key : amount + key, amount, currency));

export function typed(value: string, before: string, currency: Currency = 'EUR'): string {
  const text = value.replace(/[\s€]/g, '');
  if ((isWhole(currency) ? /^\d{0,9}$/ : /^\d{0,6}([.,]\d{0,2})?$/).test(text)) {
    const amount = text.replace(/[.,]/, t.decimal).replace(/^0+(?=\d)/, '');
    return amount.startsWith(t.decimal) ? `0${amount}` : amount;
  }
  const cents = parseCents(text, currency);
  return cents === null || value.length - before.length < 2 ? before : centsToInput(cents);
}

export function typedFee(value: string, before: string): string {
  const text = value.replace(/[\s%]/g, '');
  return /^\d{0,2}([.,]\d{0,2})?$/.test(text) ? text.replace(/[.,]/, t.decimal) : before;
}

type Paid = Pick<Entry, 'payer' | 'original' | 'at' | 'deleted'>;
const lastForeign = (payer: string, entries: Paid[]) =>
  entries.filter((e) => !e.deleted && e.original && e.payer === payer).sort((a, b) => b.at - a.at)[0]?.original;

export function withFee(draft: Draft, entries: Paid[], elsewhere: Paid[] = []): Draft {
  if (draft.fee !== null) return draft;
  const last = lastForeign(draft.payer, entries) ?? lastForeign(draft.payer, elsewhere);
  return { ...draft, fee: last ? feeText(last) : '' };
}

export const isChanged = (draft: Draft, entry: Entry, members: Member[]) =>
  parseCents(draft.amount, draft.currency) !== (entry.original?.amount ?? entry.cents) || draft.currency !== (entry.original?.currency ?? 'EUR') || draft.note.trim() !== entry.note || draft.payer !== entry.payer
  || (draft.currency !== 'EUR' && parseFee(draft.fee) !== entry.original?.fee)
  || participantsOf(draft, members).join() !== entry.participants.join();

export function currencyChoices(entries: Entry[], name: (code: Foreign) => string, locale: string): { used: Foreign[]; others: Foreign[] } {
  const paid = entries.filter((e) => !e.deleted).sort((a, b) => b.at - a.at).map((e) => e.original?.currency).filter(isForeign);
  const used = [...new Set(paid)];
  const others = FOREIGN_CODES.filter((code) => !used.includes(code)).sort((a, b) => name(a).localeCompare(name(b), locale));
  return { used, others };
}

export type Missing = 'amount' | 'amount_invalid' | 'rate' | 'who';

export const ratesFor = (rates: Rates, entry: Entry | null): Rates =>
  (entry?.original ? { ...rates, [entry.original.currency]: entry.original.rate } : rates);

export function check(draft: Draft, members: Member[], rates: Rates = {}) {
  const { currency } = draft;
  const amount = parseCents(draft.amount, currency);
  const rate = currency === 'EUR' ? null : rates[currency];
  const fee = parseFee(draft.fee);
  const original: Original | null = currency !== 'EUR' && amount !== null && rate ? { currency, amount, rate, ...(fee && { fee }) } : null;
  const euro = original ? toEuroCents(original) : currency === 'EUR' ? amount : null;
  const cents = euro !== null && euro > 0 && euro <= LIMITS.cents ? euro : null;
  const participants = participantsOf(draft, members);
  const missing: Missing | null = !draft.amount.trim() ? 'amount' : amount !== null && rate === undefined ? 'rate' : cents === null ? 'amount_invalid' : participants.length === 0 ? 'who' : null;
  return { cents, original, participants, missing };
}
