import { expect, test } from 'vitest';
import { balances } from '../../src/core/settle';
import { newId } from '../../src/shared/key';
import { TIMES } from '../../src/shared/limits';
import { makeGroup, payment, rows } from './helpers';

test('A new entry sent twice counts once and overwrites nothing', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, { cents: 3000 });
  await edit(await find(id), { cents: 5000 });
  const again = await put(id, { cents: 3000 });
  expect(again.status).toBe(200);
  expect((await find(id)).cents).toBe(5000);
  expect((await state()).entries).toHaveLength(1);
});

test('Two people edit the same expense: the second one is warned', async () => {
  const { put, edit, find } = await makeGroup();
  const id = newId();
  await put(id, {});
  const before = await find(id);
  const results = await Promise.all([edit(before, { cents: 100 }), edit(before, { cents: 200 })]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = results[0]!.status === 200 ? 100 : 200;
  expect((await find(id)).cents).toBe(winner);
  expect((await edit(before, { cents: winner })).status).toBe(200);
});

test('Delete and restore', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, {});
  await edit(await find(id), { deleted: true });
  expect(rows(await state())).toEqual([]);
  await edit(await find(id), { deleted: false });
  expect(rows(await state())).toHaveLength(2);
});

test('The order of people does not affect the calculation', async () => {
  const { ids, put, find } = await makeGroup();
  const id = newId();
  await put(id, { participants: [...ids].reverse() });
  expect((await find(id)).participants).toEqual(ids);
});

test('A date far in the future is capped', async () => {
  const { put, find } = await makeGroup();
  const id = newId();
  await put(id, { at: 9e15 });
  expect((await find(id)).at).toBeLessThanOrEqual(Date.now() + TIMES.day);
});

test('Tick, untick, tick again', async () => {
  const { put, edit, find, state } = await makeGroup();
  await put(newId(), {});
  const { group } = await state();
  const [row] = rows(await state());
  const first = newId();
  expect((await put(first, payment(row!, group.planRev))).status).toBe(200);
  expect(rows(await state())[0]!.paidBy).toBe(first);
  await edit(await find(first), { deleted: true });
  expect(rows(await state())[0]!.paidBy).toBeNull();
  const second = newId();
  await put(second, payment(row!, group.planRev));
  const after = await state();
  expect(rows(after)[0]!.paidBy).toBe(second);
  expect(after.group.planRev).toBe(group.planRev);
});

test('Two people tick the same row: it is booked once', async () => {
  const { put, state } = await makeGroup();
  await put(newId(), {});
  const { group } = await state();
  const [row] = rows(await state());
  const results = await Promise.all([put(newId(), payment(row!, group.planRev)), put(newId(), payment(row!, group.planRev))]);
  expect(results.map((r) => r.status)).toEqual([200, 200]);
  expect((await state()).entries.filter((e) => e.type === 'payment')).toHaveLength(1);
});

test('Ticking with an outdated plan or wrong amount is rejected', async () => {
  const { put, state } = await makeGroup();
  await put(newId(), {});
  const old = await state();
  const [row] = rows(old);
  await put(newId(), { cents: 600 });
  expect(await put(newId(), payment(row!, old.group.planRev))).toMatchObject({ status: 409, data: { error: 'plan_changed' } });
  expect(await put(newId(), payment(row!, (await state()).group.planRev))).toMatchObject({ status: 409, data: { error: 'plan_changed' } });
});

test('Changing only the note keeps ticks', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, {});
  const { group } = await state();
  await put(newId(), payment(rows(await state())[0]!, group.planRev));
  await edit(await find(id), { note: 'Pizza' });
  expect(rows(await state()).filter((r) => r.paidBy)).toHaveLength(1);
});

test('Changing payer or participants recalculates, paid money stays visible', async () => {
  for (const change of [(ids: string[]) => ({ payer: ids[1]! }), (ids: string[]) => ({ participants: ids.slice(0, 2) })]) {
    const { ids, put, edit, find, state } = await makeGroup();
    const id = newId();
    await put(id, {});
    const before = await state();
    await put(newId(), payment(rows(before).find((r) => r.from === ids[2])!, before.group.planRev));
    await edit(await find(id), change(ids));
    const after = await state();
    expect(after.group.planRev).toBeGreaterThan(before.group.planRev);
    const open = balances(after.members, after.entries);
    for (const r of rows(after)) {
      open.set(r.from, open.get(r.from)! + r.cents);
      open.set(r.to, open.get(r.to)! - r.cents);
    }
    expect([...open.values()].every((cents) => cents === 0)).toBe(true);
  }
});

test('Neither amount nor type of a payment can be changed', async () => {
  const { put, edit, find, state } = await makeGroup();
  await put(newId(), {});
  const { group } = await state();
  const id = newId();
  await put(id, payment(rows(await state())[0]!, group.planRev));
  expect((await edit(await find(id), { cents: 1 })).status).toBe(400);
  expect((await edit(await find(id), { type: 'expense', planRev: null })).status).toBe(400);
});

test('Restoring a payment from an old plan: no money disappears', async () => {
  const { ids, put, edit, find, state } = await makeGroup();
  await put(newId(), { cents: 3000 });
  let s = await state();
  const oldPayment = newId();
  await put(oldPayment, payment(rows(s).find((r) => r.from === ids[1])!, s.group.planRev));
  await edit(await find(oldPayment), { deleted: true });
  await put(newId(), { cents: 600 });
  s = await state();
  await put(newId(), payment(rows(s).find((r) => r.from === ids[1])!, s.group.planRev));
  await edit(await find(oldPayment), { deleted: false });

  s = await state();
  expect(balances(s.members, s.entries).get(ids[1]!)).toBe(1000);
  expect(rows(s).some((r) => r.from === ids[1])).toBe(false);
  expect(rows(s).some((r) => r.to === ids[1])).toBe(true);
});

test('Restoring a payment from an old plan although the same row was ticked differently', async () => {
  const { put, edit, find, state } = await makeGroup();
  await put(newId(), {});
  const s = await state();
  const [a, b] = [newId(), newId()];
  await put(a, payment(rows(s)[0]!, s.group.planRev));
  await edit(await find(a), { deleted: true });
  await put(b, payment(rows(s)[0]!, s.group.planRev));
  await put(newId(), { cents: 600 });
  expect(await edit(await find(a), { deleted: false })).toMatchObject({ status: 409, data: { error: 'already_paid' } });
  expect((await find(a)).deleted).toBe(true);
});
