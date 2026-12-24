import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { balances, plan, split, totals, transfers } from '../../src/core/settle';
import type { Entry } from '../../src/shared/types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));
let counter = 0;
const expense = (payer: string, cents: number, participants: string[], extra: Partial<Entry> = {}): Entry => ({
  id: `e${counter++}`, type: 'expense', payer, participants, cents, note: '', at: 0, planRev: null, deleted: false, rev: 1, ...extra,
});
const abc = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

/** Zufällige Gruppe mit Ausgaben. */
const group = (maxPeople: number, maxCents = 100_000) =>
  fc.integer({ min: 2, max: maxPeople }).chain((n) => {
    const id = fc.integer({ min: 0, max: n - 1 }).map((i) => `p${i}`);
    return fc.record({
      members: fc.constant(people(n)),
      entries: fc.array(
        fc.record({
          payer: id,
          participants: fc.uniqueArray(id, { minLength: 1, maxLength: n }).map((ids) => ids.sort()),
          cents: fc.integer({ min: 1, max: maxCents }),
        }).map((e) => expense(e.payer, e.cents, e.participants)),
        { minLength: 1, maxLength: 12 },
      ),
    });
  });

test('Restcents trägt, wer bezahlt hat, sonst die Ersten der Liste', () => {
  expect([...split(expense('b', 1000, ['a', 'b', 'c'])).values()]).toEqual([333, 334, 333]);
  expect([...split(expense('d', 1001, ['a', 'b', 'c'])).values()]).toEqual([334, 334, 333]);
});

test('Nur für eine andere Person: sie schuldet alles', () => {
  expect(transfers(balances(abc, [expense('a', 1500, ['b'])]))).toEqual([{ from: 'b', to: 'a', cents: 1500 }]);
});

test('Gelöschte Einträge zählen nicht', () => {
  expect(transfers(balances(abc, [expense('a', 1500, ['b'], { deleted: true })]))).toEqual([]);
});

test('Knifflig: größter Schuldner an größten Gläubiger wäre hier eine Zahlung zu viel', () => {
  const five = [...abc, { id: 'e' }];
  // Salden: a -5, b -4, c -2, d +6, e +5. {a,e} und {b,c,d} gehen jeweils in sich auf.
  const entries = [expense('e', 500, ['a']), expense('d', 400, ['b']), expense('d', 200, ['c'])];
  expect(transfers(balances(five, entries))).toHaveLength(3);
});

test('Je Person: ausgelegt, Anteil, offen', () => {
  const entries = [expense('a', 4000, ['a', 'b', 'c', 'd']), expense('b', 1000, ['a'], { type: 'payment', planRev: 1 })];
  expect(totals(abc, entries).slice(0, 3)).toEqual([
    { id: 'a', paid: 4000, share: 1000, open: 2000 },
    { id: 'b', paid: 0, share: 1000, open: 0 },
    { id: 'c', paid: 0, share: 1000, open: -1000 },
  ]);
});

test('Zufällig: Salden ergeben 0, der Plan gleicht alles aus, kein Paar doppelt', () => {
  fc.assert(fc.property(group(9), ({ members, entries }) => {
    const saldo = balances(members, entries);
    expect([...saldo.values()].reduce((a, b) => a + b)).toBe(0);
    const rows = transfers(saldo);
    expect(rows.length).toBeLessThan(members.length);
    expect(new Set(rows.map((r) => `${r.from} ${r.to}`)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.cents).toBeGreaterThan(0);
      saldo.set(r.from, saldo.get(r.from)! + r.cents);
      saldo.set(r.to, saldo.get(r.to)! - r.cents);
    }
    expect([...saldo.values()].every((c) => c === 0)).toBe(true);
  }), { numRuns: 1000 });
});

test('Zufällig: Abhaken ändert keine Zeile, am Ende sind alle quitt', () => {
  fc.assert(fc.property(group(7), fc.array(fc.nat(), { minLength: 10, maxLength: 10 }), ({ members, entries }, picks) => {
    const strip = () => plan(members, entries, 7).map(({ from, to, cents }) => ({ from, to, cents }));
    const before = strip();
    for (;;) {
      const open = plan(members, entries, 7).filter((r) => r.paidBy === null);
      if (open.length === 0) break;
      const row = open[picks.pop()! % open.length]!;
      entries.push(expense(row.from, row.cents, [row.to], { type: 'payment', planRev: 7 }));
      expect(strip()).toEqual(before);
    }
    expect([...balances(members, entries).values()].every((c) => c === 0)).toBe(true);
    // Ein neuer Plan rechnet die Haken ein, also bleibt nichts offen.
    expect(plan(members, entries, 8)).toEqual([]);
  }), { numRuns: 500 });
});

/** Unabhängige Gegenprobe: alle Wege durchprobieren, den ersten Saldo auszugleichen. */
function bruteForce(values: number[]): number {
  const [first, ...rest] = values.filter((x) => x !== 0);
  if (first === undefined) return 0;
  let best = Infinity;
  rest.forEach((x, i) => {
    if (x * first < 0) best = Math.min(best, 1 + bruteForce(rest.with(i, x + first)));
  });
  return best;
}

test('Zufällig: immer die kleinstmögliche Zahl an Zahlungen', () => {
  // Kleine Beträge, damit Salden oft genau aufgehen.
  fc.assert(fc.property(group(7, 5), ({ members, entries }) => {
    const saldo = balances(members, entries);
    expect(transfers(saldo)).toHaveLength(bruteForce([...saldo.values()]));
  }), { numRuns: 1000 });
});

test('Große Gruppen: 16 Personen schnell genug, 50 mit höchstens 49 Zahlungen', () => {
  for (const n of [16, 50]) {
    const members = people(n);
    const entries = members.map((m, i) => expense(m.id, 1000 + i * i * 7, members.map((x) => x.id)));
    const start = performance.now();
    expect(transfers(balances(members, entries)).length).toBeLessThan(n);
    expect(performance.now() - start).toBeLessThan(500);
  }
});
