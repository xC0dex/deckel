import { split } from '../core/settle';
import type { Entry, HistoryItem, Member } from '../shared/types';
import { t } from './i18n';
import { formatCents, formatMoney } from './money';

export interface Circle {
  members: Member[];
  me: string | null;
}

export function who({ members, me }: Circle, id: string, form: 'subject' | 'dative' | 'accusative' = 'subject'): string {
  return id === me ? t.words.you[form] : members.find((m) => m.id === id)?.name ?? t.words.unknown;
}

const missingFrom = ({ members }: Circle, ids: string[]) => members.filter((m) => !m.hidden && !ids.includes(m.id));
const isEveryone = (circle: Circle, ids: string[]) => ids.length > 1 && missingFrom(circle, ids).length === 0;

export function forWhom(circle: Circle, ids: string[]): string {
  if (isEveryone(circle, ids)) return t.words.everyone;
  if (ids.length <= 2) return ids.map((id) => who(circle, id, 'accusative')).join(t.words.and);
  const missing = missingFrom(circle, ids);
  if (missing.length === 1) return t.words.everyoneBut(who(circle, missing[0]!.id, 'dative'));
  return t.words.people(ids.length);
}

export const priceOf = ({ cents, original }: Pick<Entry, 'cents' | 'original'>) =>
  (original ? formatMoney(original.amount, original.currency) : formatCents(cents));

export function paidText(circle: Circle, { payer, participants, ...money }: Pick<Entry, 'payer' | 'participants' | 'cents' | 'original'>): string {
  const paid = t.words.paid(who(circle, payer), payer === circle.me, priceOf(money));
  return isEveryone(circle, participants) ? paid : paid + t.words.paidFor(forWhom(circle, participants));
}

export const transferText = (circle: Circle, { payer, participants, cents }: Pick<Entry, 'payer' | 'participants' | 'cents'>): string =>
  t.words.transferred(who(circle, payer), payer === circle.me, who(circle, participants[0]!, 'dative'), formatCents(cents));

export const planText = (circle: Circle, from: string, to: string): string =>
  t.words.transfers(who(circle, from), from === circle.me, who(circle, to, 'dative'));

export function effectOn(me: string, entry: Pick<Entry, 'payer' | 'participants' | 'cents'>): number | null {
  if (entry.payer !== me && !entry.participants.includes(me)) return null;
  return (entry.payer === me ? entry.cents : 0) - (split(entry).get(me) ?? 0);
}

export const signed = (cents: number) => `${cents < 0 ? '−' : '+'}${formatCents(Math.abs(cents))}`;

export function eachText(circle: Circle, { payer, participants, cents }: Pick<Entry, 'payer' | 'participants' | 'cents'>): string {
  const [first] = participants;
  if (first === undefined) return '';
  if (participants.length === 1) {
    if (first === payer) return t.words.onlyPayer;
    return t.words.owes(who(circle, first), first === circle.me, who(circle, payer, 'dative'), formatCents(cents));
  }
  return t.words.each(formatCents(Math.floor(cents / participants.length)), cents % participants.length === 0);
}

export function dayOf(at: number, now = Date.now()): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days === 0) return t.words.today;
  if (days === 1) return t.words.yesterday;
  const otherYear = new Date(at).getFullYear() !== new Date(now).getFullYear();
  return new Date(at).toLocaleDateString(t.locale, { weekday: 'short', day: 'numeric', month: 'long', ...(otherYear && { year: 'numeric' }) });
}
export const timeOf = (at: number) => new Date(at).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' });
export const dateOf = (at: number) => new Date(at).toLocaleDateString(t.locale, { day: 'numeric', month: 'long' });

export function byDay<T extends { at: number }>(items: T[], now = Date.now()): { day: string; items: T[] }[] {
  const days: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.at, now);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(item);
  }
  return days;
}

function entryName(entry: Entry | undefined): string {
  if (!entry) return t.words.anEntry;
  if (entry.type === 'payment') return t.words.aTransfer;
  return entry.note ? t.common.quote(entry.note) : t.words.anExpense;
}

export function historyText(circle: Circle, item: HistoryItem, entry: Entry | undefined): string {
  const amount = entry?.rev === item.rev ? ` (${priceOf(entry)})` : '';
  const target = item.target ?? '';
  const joined = item.action === 'member_added' && item.actor === item.target;
  return t.history[joined ? 'joined' : item.action]({
    actor: item.actor === null ? t.words.someone : who(circle, item.actor),
    mine: item.actor !== null && item.actor === circle.me,
    target: who(circle, target, 'accusative'),
    targetIsMe: target === circle.me,
    entry: entryName(entry) + amount,
    payment: entry?.type === 'payment',
  });
}
