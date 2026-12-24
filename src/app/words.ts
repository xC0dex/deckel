/** Sprache der Oberfläche. Ohne DOM, damit testbar. Die eigene Person heißt überall "du". */
import { formatCents, formatMoney } from '../core/money';
import { split } from '../core/settle';
import type { Entry, HistoryItem, Member } from '../shared/types';

export interface Circle {
  members: Member[];
  me: string | null;
}

const YOU = { wer: 'Du', wem: 'dir', wen: 'dich' };

/** "Du" / "dir" / "dich" oder der Name. */
export function who({ members, me }: Circle, id: string, form: keyof typeof YOU = 'wer'): string {
  return id === me ? YOU[form] : members.find((m) => m.id === id)?.name ?? 'Unbekannt';
}

/** Für wen eine Ausgabe war: "alle", "dich und Ben", "alle außer Eva", "3 Leute". */
export function forWhom(circle: Circle, ids: string[]): string {
  const missing = circle.members.filter((m) => !m.hidden && !ids.includes(m.id));
  if (ids.length > 1 && missing.length === 0) return 'alle';
  if (ids.length <= 2) return ids.map((id) => who(circle, id, 'wen')).join(' und ');
  if (missing.length === 1) return `alle außer ${who(circle, missing[0]!.id, 'wem')}`;
  return `${ids.length} Leute`;
}

/** Was wirklich bezahlt wurde, in der Währung von dort. */
export const priceOf = ({ cents, original }: Pick<Entry, 'cents' | 'original'>) =>
  (original ? formatMoney(original.amount, original.currency) : formatCents(cents));

/** "Ben hat 47,50 € bezahlt". Für wen, steht nur dabei, wenn nicht alle dabei sind. */
export function paidText(circle: Circle, { payer, participants, ...money }: Pick<Entry, 'payer' | 'participants' | 'cents' | 'original'>): string {
  const whom = forWhom(circle, participants);
  return `${who(circle, payer)} ${payer === circle.me ? 'hast' : 'hat'} ${priceOf(money)} bezahlt${whom === 'alle' ? '' : `, für ${whom}`}`;
}

/** "Finn hat dir 20,00 € überwiesen" */
export const transferText = (circle: Circle, { payer, participants, cents }: Pick<Entry, 'payer' | 'participants' | 'cents'>): string =>
  `${who(circle, payer)} ${payer === circle.me ? 'hast' : 'hat'} ${who(circle, participants[0]!, 'wem')} ${formatCents(cents)} überwiesen`;

/** Was ein Eintrag für mich bedeutet: positiv kommt zu mir, negativ kostet mich, null heißt ohne mich. */
export function effectOn(me: string, entry: Pick<Entry, 'payer' | 'participants' | 'cents'>): number | null {
  if (entry.payer !== me && !entry.participants.includes(me)) return null;
  return (entry.payer === me ? entry.cents : 0) - (split(entry).get(me) ?? 0);
}

export const signed = (cents: number) => `${cents < 0 ? '−' : '+'}${formatCents(Math.abs(cents))}`;

/** Der Text neben dem Betrag: was die Eingabe für die anderen heißt. */
export function eachText(circle: Circle, { payer, participants, cents }: Pick<Entry, 'payer' | 'participants' | 'cents'>): string {
  const [first] = participants;
  if (first === undefined) return '';
  if (participants.length === 1) {
    if (first === payer) return 'Betrifft sonst niemanden';
    return `${who(circle, first)} ${first === circle.me ? 'schuldest' : 'schuldet'} ${who(circle, payer, 'wem')} ${formatCents(cents)}`;
  }
  return `${cents % participants.length ? 'je rund' : 'je'} ${formatCents(Math.floor(cents / participants.length))}`;
}

export function dayOf(at: number, now = Date.now()): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days === 0) return 'Heute';
  if (days === 1) return 'Gestern';
  const otherYear = new Date(at).getFullYear() !== new Date(now).getFullYear();
  return new Date(at).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', ...(otherYear && { year: 'numeric' }) });
}
export const timeOf = (at: number) => new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
export const dateOf = (at: number) => new Date(at).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });

/** Nach Tagen gruppiert, Reihenfolge bleibt. */
export function byDay<T extends { at: number }>(items: T[], now = Date.now()): { day: string; items: T[] }[] {
  const days: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.at, now);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(item);
  }
  return days;
}

/** Ein Satz für den Verlauf. */
export function historyText(circle: Circle, item: HistoryItem, entry: Entry | undefined): string {
  const mine = item.actor !== null && item.actor === circle.me;
  const actor = item.actor === null ? 'Jemand' : who(circle, item.actor);
  const has = mine ? 'hast' : 'hat';
  if (item.action === 'member_added' && item.actor === item.target) return `${actor} ${mine ? 'bist' : 'ist'} beigetreten`;

  // Bekannt ist nur der heutige Betrag. An älteren Zeilen wäre er womöglich falsch.
  const amount = entry?.rev === item.rev ? ` (${priceOf(entry)})` : '';
  const entryName = !entry ? 'einen Eintrag'
    : `${entry.type === 'payment' ? 'eine Überweisung' : entry.note ? `„${entry.note}“` : 'eine Ausgabe'}${amount}`;
  const target = item.target ?? '';
  const done = {
    group_created: 'die Gruppe angelegt',
    group_renamed: 'die Gruppe umbenannt',
    group_deleted: 'die Gruppe gelöscht',
    group_restored: 'die Gruppe wiederhergestellt',
    member_added: `${who(circle, target, 'wen')} hinzugefügt`,
    member_changed: `${target === circle.me ? 'deine Angaben' : `die Angaben von ${who(circle, target)}`} geändert`,
    entry_added: `${entryName} ${entry?.type === 'payment' ? 'abgehakt' : 'eingetragen'}`,
    entry_changed: `${entryName} geändert`,
    entry_deleted: `${entryName} ${entry?.type === 'payment' ? 'zurückgenommen' : 'gelöscht'}`,
    entry_restored: `${entryName} wiederhergestellt`,
  }[item.action];
  return `${actor} ${has} ${done}`;
}
