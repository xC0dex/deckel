import { isForeign, toEuroCents, type Original } from './currency';
import { isId } from './key';
import { LIMITS, TIMES } from './limits';
import type { CreateGroup, PatchGroup, PutEntry, PutMember } from './types';

export class InvalidInput extends Error {}

function check(ok: unknown): asserts ok {
  if (!ok) throw new InvalidInput();
}

type Fields = Record<string, unknown>;

/** Nur bekannte Felder. Ein Tippfehler im Aufruf soll auffallen, nicht still verschwinden. */
function object(value: unknown, allowed: string[]): Fields {
  check(typeof value === 'object' && value !== null && !Array.isArray(value));
  check(Object.keys(value).every((key) => allowed.includes(key)));
  return value as Fields;
}

/** Steuer-, Umbruch- und Richtungszeichen könnten Zeilen oder Namen optisch verfälschen. */
export const cleanText = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim();

function text(value: unknown, max: number, min = 1): string {
  check(typeof value === 'string');
  const clean = cleanText(value);
  check(clean.length >= min && clean.length <= max);
  return clean;
}

/** Was gleich aussieht, zählt als gleich. Nur zum Vergleichen: Gespeichert zerstörte das Emojis. */
const nameKey = (name: string) => name.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('de');

function visibleName(value: unknown, max: number): string {
  const name = text(value, max);
  check(nameKey(name) !== ''); // Nur unsichtbare Zeichen
  return name;
}

function id(value: unknown): string {
  check(isId(value));
  return value;
}

const actor = (value: unknown) => (value === null || value === undefined ? null : id(value));

function whole(value: unknown, min: number, max: number): number {
  check(Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max);
  return value as number;
}

function flag(value: unknown): boolean {
  check(typeof value === 'boolean');
  return value;
}

/** Der Euro-Betrag muss zum Kurs passen, sonst zeigte die Liste etwas anderes, als abgerechnet wird. */
function original(value: unknown, cents: number): Original | null {
  if (value === null || value === undefined) return null;
  const v = object(value, ['currency', 'amount', 'rate']);
  check(isForeign(v.currency));
  check(typeof v.rate === 'number' && Number.isFinite(v.rate) && v.rate > 0);
  const result = { currency: v.currency, amount: whole(v.amount, 1, LIMITS.cents), rate: v.rate };
  check(toEuroCents(result) === cents);
  return result;
}

const unique = (values: string[]) => new Set(values).size === values.length;
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);

export function parseCreateGroup(value: unknown): CreateGroup {
  const v = object(value, ['name', 'members']);
  check(Array.isArray(v.members) && v.members.length >= 1 && v.members.length <= LIMITS.members);
  const members = v.members.map((m) => {
    const fields = object(m, ['id', 'name']);
    return { id: id(fields.id), name: visibleName(fields.name, LIMITS.memberName) };
  });
  check(unique(members.map((m) => m.id)));
  check(unique(members.map((m) => nameKey(m.name))));
  return { name: visibleName(v.name, LIMITS.groupName), members };
}

export function parsePatchGroup(value: unknown): PatchGroup {
  const v = object(value, ['actor', 'name', 'deleted']);
  // Genau eine Änderung je Anfrage, damit der Verlauf eindeutig bleibt.
  check((v.name === undefined) !== (v.deleted === undefined));
  return v.name === undefined
    ? { actor: actor(v.actor), deleted: flag(v.deleted) }
    : { actor: actor(v.actor), name: visibleName(v.name, LIMITS.groupName) };
}

export function parsePutMember(value: unknown): PutMember {
  const v = object(value, ['actor', 'base', 'name', 'hidden']);
  return {
    actor: actor(v.actor),
    base: whole(v.base, 0, Number.MAX_SAFE_INTEGER),
    name: visibleName(v.name, LIMITS.memberName),
    hidden: flag(v.hidden),
  };
}

export function parsePutEntry(value: unknown, now: number): PutEntry {
  const v = object(value, ['actor', 'base', 'type', 'payer', 'participants', 'cents', 'original', 'note', 'at', 'planRev', 'deleted']);
  check(v.type === 'expense' || v.type === 'payment');
  check(Array.isArray(v.participants) && v.participants.length >= 1 && v.participants.length <= LIMITS.members);
  const participants = v.participants.map(id);
  check(unique(participants));
  const payer = id(v.payer);
  const payment = v.type === 'payment';
  const cents = whole(v.cents, 1, LIMITS.cents);
  const paid = original(v.original, cents);
  if (payment) check(participants.length === 1 && participants[0] !== payer && paid === null);
  else check(v.planRev === null || v.planRev === undefined);
  return {
    actor: actor(v.actor),
    base: whole(v.base, 0, Number.MAX_SAFE_INTEGER),
    type: v.type,
    payer,
    participants,
    cents,
    original: paid,
    note: text(v.note, LIMITS.note, 0),
    // Geräteuhren gehen falsch. Einen Tag Vorlauf dulden, sonst zählt die Serverzeit.
    at: Math.min(whole(v.at, 0, Number.MAX_SAFE_INTEGER), now + TIMES.day),
    planRev: payment ? whole(v.planRev, 1, Number.MAX_SAFE_INTEGER) : null,
    deleted: flag(v.deleted),
  };
}
