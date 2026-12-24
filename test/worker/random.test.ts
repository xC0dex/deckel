import { expect, test } from 'vitest';
import { balances } from '../../src/core/settle';
import { newId } from '../../src/shared/key';
import { makeGroup, payment, rows } from './helpers';

function generator(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

test('Random sequences: plan and balances match after every step', async () => {
  await Promise.all([1, 2, 3, 4, 5].map(async (seed) => {
    const random = generator(seed);
    const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
    const { ids, put, edit, state } = await makeGroup(5);
    let local = await state();
    for (let step = 0; step < 25; step++) {
      const s = local;
      const planned = rows(s);
      const open = planned.filter((r) => r.paidBy === null);
      const dice = random();
      let result;
      if (dice < 0.35 || s.entries.length === 0) {
        const who = ids.filter(() => random() < 0.6);
        result = await put(newId(), { payer: pick(ids), participants: who.length ? who : [ids[0]!], cents: 1 + Math.floor(random() * 9999) });
      } else if (dice < 0.7 && open.length) result = await put(newId(), payment(pick(open), s.group.planRev));
      else {
        const entry = pick(s.entries);
        result = await edit(entry, { deleted: !entry.deleted });
      }
      expect([200, 409], `Startwert ${seed}, Schritt ${step}`).toContain(result.status);

      const after = await state();
      const ticks = after.entries.filter((e) => e.type === 'payment' && !e.deleted && e.planRev === after.group.planRev);
      expect(rows(after).filter((r) => r.paidBy !== null)).toHaveLength(ticks.length);
      const balance = balances(after.members, after.entries);
      for (const r of rows(after)) if (r.paidBy === null) {
        balance.set(r.from, balance.get(r.from)! + r.cents);
        balance.set(r.to, balance.get(r.to)! - r.cents);
      }
      expect([...balance.values()].every((c) => c === 0)).toBe(true);
      if (after.group.planRev === s.group.planRev) {
        expect(rows(after).map((r) => [r.from, r.to, r.cents])).toEqual(planned.map((r) => [r.from, r.to, r.cents]));
      }
      local = after;
    }
    expect(local.rev).toBeGreaterThan(1);
  }));
}, 30_000);
