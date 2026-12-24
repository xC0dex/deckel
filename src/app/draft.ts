/** Eingabe einer Ausgabe. Ohne DOM, damit testbar: Hier entscheidet sich, wer mitzahlt. */
import { centsToInput, parseCents } from '../core/money';
import type { Entry, Member } from '../shared/types';

export interface Draft {
  amount: string;
  note: string;
  payer: string;
  /** "all" heißt: alle Sichtbaren, auch wer erst noch beitritt. Eine Auswahl von Hand bleibt genau so. */
  who: 'all' | ReadonlySet<string>;
}

export const newDraft = (me: string): Draft => ({ amount: '', note: '', payer: me, who: 'all' });

/** Beim Ändern gilt immer die gespeicherte Auswahl. Wer später beitrat, zahlt alte Ausgaben nicht mit. */
export const draftOf = (entry: Entry): Draft => ({
  amount: centsToInput(entry.cents), note: entry.note, payer: entry.payer, who: new Set(entry.participants),
});

/** Für das Neuladen mitten in der Eingabe. Ein Set lässt sich nicht direkt als JSON speichern. */
export const packDraft = (draft: Draft) => JSON.stringify({ ...draft, who: draft.who === 'all' ? 'all' : [...draft.who] });
/** null, wenn nichts Brauchbares gespeichert ist oder es zu Personen gehört, die es nicht gibt. */
export function unpackDraft(raw: string | null, members: Member[]): Draft | null {
  try {
    const { amount, note, payer, who } = JSON.parse(raw ?? '') as Omit<Draft, 'who'> & { who: 'all' | string[] };
    const known = (id: string) => members.some((m) => m.id === id);
    if (typeof amount !== 'string' || typeof note !== 'string' || !known(payer)) return null;
    return { amount, note, payer, who: who === 'all' ? who : new Set(who.filter(known)) };
  } catch {
    return null;
  }
}

const isIn = (draft: Draft, member: Member) => (draft.who === 'all' ? !member.hidden : draft.who.has(member.id));

export const participantsOf = (draft: Draft, members: Member[]) => members.filter((m) => isIn(draft, m)).map((m) => m.id);

/** Wer zur Auswahl steht: alle Sichtbaren und jeder, der in dieser Ausgabe schon vorkommt. */
export const choicesFor = (draft: Draft, members: Member[]) =>
  members.filter((m) => !m.hidden || m.id === draft.payer || isIn(draft, m));

export function toggle(draft: Draft, members: Member[], id: string): Draft {
  const who = new Set(participantsOf(draft, members));
  if (!who.delete(id)) who.add(id);
  return { ...draft, who };
}

export const include = (draft: Draft, id: string): Draft =>
  (draft.who === 'all' ? draft : { ...draft, who: new Set([...draft.who, id]) });

/** Eine Zifferntaste. "x" löscht die letzte Stelle. Ist der ganze Betrag markiert (whole), ersetzt ihn die Ziffer. */
export const press = (amount: string, key: string, whole = false) =>
  (key === 'x' ? amount.slice(0, -1) : typed(whole ? key : amount + key, amount));

/** Eingabe oder Einfügen ins Betragsfeld. Was kein Betrag werden kann, lässt den alten Stand stehen. */
export function typed(value: string, before: string): string {
  const text = value.replace(/[\s€]/g, '');
  if (/^\d{0,6}([.,]\d{0,2})?$/.test(text)) {
    const amount = text.replace('.', ',').replace(/^0+(?=\d)/, '');
    return amount.startsWith(',') ? `0${amount}` : amount;
  }
  const cents = parseCents(text);
  return cents === null || value.length - before.length < 2 ? before : centsToInput(cents);
}

export const isChanged = (draft: Draft, entry: Entry, members: Member[]) =>
  parseCents(draft.amount) !== entry.cents || draft.note.trim() !== entry.note || draft.payer !== entry.payer
  || participantsOf(draft, members).join() !== entry.participants.join();

export type Missing = 'amount' | 'amount_invalid' | 'who';

export function check(draft: Draft, members: Member[]) {
  const cents = parseCents(draft.amount);
  const participants = participantsOf(draft, members);
  const missing: Missing | null = cents === null ? (draft.amount.trim() ? 'amount_invalid' : 'amount') : participants.length === 0 ? 'who' : null;
  return { cents, participants, missing };
}
