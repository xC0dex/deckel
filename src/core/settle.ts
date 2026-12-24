/** Aufteilung und Abrechnung. Läuft unverändert im Browser und auf dem Server. */
import type { Entry, Member } from '../shared/types';

type Shared = Pick<Entry, 'payer' | 'participants' | 'cents'>;
type Counted = Shared & Pick<Entry, 'type' | 'planRev' | 'deleted'>;

export interface Transfer {
  from: string;
  to: string;
  cents: number;
}
export interface PlanRow extends Transfer {
  /** ID der Zahlung, falls abgehakt. */
  paidBy: string | null;
}

/** Gleichmäßig teilen. Restcents trägt, wer bezahlt hat, sonst die Ersten der Liste. */
export function split({ payer, participants, cents }: Shared): Map<string, number> {
  const base = Math.floor(cents / participants.length);
  const rest = cents - base * participants.length;
  const shares = new Map(participants.map((id) => [id, base]));
  if (shares.has(payer)) shares.set(payer, base + rest);
  else for (const id of participants.slice(0, rest)) shares.set(id, base + 1);
  return shares;
}

/** Saldo je Person: positiv bekommt Geld, negativ schuldet Geld. Die Summe ist immer 0. */
export function balances(members: Pick<Member, 'id'>[], entries: (Shared & Pick<Entry, 'deleted'>)[]): Map<string, number> {
  const result = new Map(members.map((m) => [m.id, 0]));
  const add = (id: string, cents: number) => {
    const before = result.get(id);
    if (before === undefined) throw new Error('Eintrag mit unbekannter Person');
    result.set(id, before + cents);
  };
  for (const entry of entries) {
    if (entry.deleted) continue;
    add(entry.payer, entry.cents);
    for (const [id, share] of split(entry)) add(id, -share);
  }
  return result;
}

interface Open {
  id: string;
  cents: number;
}

/**
 * Zerlegt offene Salden in möglichst viele Gruppen, die in sich aufgehen.
 * Eine Gruppe mit k Personen braucht k - 1 Zahlungen, also gilt:
 * mehr Gruppen = weniger Zahlungen. Das Ergebnis ist minimal.
 */
function settlingGroups(open: Open[]): Open[][] {
  const n = open.length;
  if (n === 0) return [];
  if (n > 16) return [open]; // Zu viele Kombinationen, dann reicht höchstens n - 1.
  const size = 1 << n;
  const sum = new Float64Array(size);
  const count = new Uint8Array(size); // meiste aufgehende Gruppen in dieser Teilmenge
  const last = new Uint8Array(size); // zuletzt hinzugefügte Person auf dem besten Weg
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)]! + open[low]!.cents;
    let best = -1;
    for (let i = 0; i < n; i++) {
      const before = count[mask ^ (1 << i)]!;
      if (mask & (1 << i) && before > best) {
        best = before;
        last[mask] = i;
      }
    }
    count[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }
  const result: Open[][] = [];
  for (let mask = size - 1; mask; mask ^= 1 << last[mask]!) {
    if (sum[mask] === 0) result.push([]);
    result.at(-1)!.push(open[last[mask]!]!);
  }
  return result;
}

/** Die Zahlungen, die alle Salden auf 0 bringen. Jedes Paar kommt höchstens einmal vor. */
export function transfers(saldo: Map<string, number>): Transfer[] {
  const open = [...saldo].map(([id, cents]) => ({ id, cents })).filter((o) => o.cents !== 0);
  const result: Transfer[] = [];
  for (const group of settlingGroups(open)) {
    for (;;) {
      const from = group.reduce((a, b) => (b.cents < a.cents ? b : a));
      const to = group.reduce((a, b) => (b.cents > a.cents ? b : a));
      if (from.cents === 0) break;
      const cents = Math.min(-from.cents, to.cents);
      result.push({ from: from.id, to: to.id, cents });
      from.cents += cents;
      to.cents -= cents;
    }
  }
  return result.sort((a, b) => b.cents - a.cents);
}

/**
 * Der Plan "wer überweist wem". Zahlungen mit dem aktuellen planRev sind Haken an ihrer
 * Zeile und ändern den Plan nicht. Alles andere ist eingerechnet.
 */
export function plan(members: Pick<Member, 'id'>[], entries: (Counted & Pick<Entry, 'id'>)[], planRev: number): PlanRow[] {
  const isTick = (e: Counted) => e.type === 'payment' && e.planRev === planRev;
  const rows = transfers(balances(members, entries.filter((e) => !isTick(e))));
  const ticks = entries.filter((e) => isTick(e) && !e.deleted);
  return rows.map((row) => ({
    ...row,
    paidBy: ticks.find((t) => t.payer === row.from && t.participants[0] === row.to && t.cents === row.cents)?.id ?? null,
  }));
}

export interface PersonTotal {
  id: string;
  paid: number;
  share: number;
  open: number;
}

/** Je Person: ausgelegt, eigener Anteil und offener Saldo nach allen Zahlungen. */
export function totals(members: Pick<Member, 'id'>[], entries: Counted[]): PersonTotal[] {
  const open = balances(members, entries);
  const rows = new Map(members.map((m) => [m.id, { id: m.id, paid: 0, share: 0, open: open.get(m.id)! }]));
  for (const entry of entries) {
    if (entry.deleted || entry.type === 'payment') continue;
    rows.get(entry.payer)!.paid += entry.cents;
    for (const [id, share] of split(entry)) rows.get(id)!.share += share;
  }
  return [...rows.values()];
}
