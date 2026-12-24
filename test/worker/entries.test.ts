import { expect, test } from 'vitest';
import { balances } from '../../src/core/settle';
import { newId } from '../../src/shared/key';
import { TIMES } from '../../src/shared/limits';
import { makeGroup, payment, rows } from './helpers';

// ---------- Einträge ----------

test('Neuer Eintrag doppelt gesendet zählt einmal und überschreibt nichts', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, { cents: 3000 });
  await edit(await find(id), { cents: 5000 });
  const again = await put(id, { cents: 3000 }); // Antwort ging verloren, Gerät sendet erneut
  expect(again.status).toBe(200);
  expect((await find(id)).cents).toBe(5000);
  expect((await state()).entries).toHaveLength(1);
});

test('Zwei ändern dieselbe Ausgabe: der Zweite wird gewarnt', async () => {
  const { put, edit, find } = await makeGroup();
  const id = newId();
  await put(id, {});
  const before = await find(id);
  const results = await Promise.all([edit(before, { cents: 100 }), edit(before, { cents: 200 })]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = results[0]!.status === 200 ? 100 : 200;
  expect((await find(id)).cents).toBe(winner);
  // Dieselbe Änderung noch einmal, weil die Antwort verloren ging: kein Fehler.
  expect((await edit(before, { cents: winner })).status).toBe(200);
});

test('Löschen und wiederherstellen', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, {});
  await edit(await find(id), { deleted: true });
  expect(rows(await state())).toEqual([]);
  await edit(await find(id), { deleted: false });
  expect(rows(await state())).toHaveLength(2);
});

test('Reihenfolge der Personen ist egal für die Rechnung', async () => {
  const { ids, put, find } = await makeGroup();
  const id = newId();
  await put(id, { participants: [...ids].reverse() });
  expect((await find(id)).participants).toEqual(ids);
});

test('Datum weit in der Zukunft wird begrenzt', async () => {
  const { put, find } = await makeGroup();
  const id = newId();
  await put(id, { at: 9e15 });
  expect((await find(id)).at).toBeLessThanOrEqual(Date.now() + TIMES.day);
});

// ---------- Abhaken ----------

test('Haken setzen, zurücknehmen, wieder setzen', async () => {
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

test('Zwei haken dieselbe Zeile ab: gebucht wird einmal', async () => {
  const { put, state } = await makeGroup();
  await put(newId(), {});
  const { group } = await state();
  const [row] = rows(await state());
  const results = await Promise.all([put(newId(), payment(row!, group.planRev)), put(newId(), payment(row!, group.planRev))]);
  expect(results.map((r) => r.status)).toEqual([200, 200]);
  expect((await state()).entries.filter((e) => e.type === 'payment')).toHaveLength(1);
});

test('Abhaken mit veraltetem Plan oder falschem Betrag wird abgelehnt', async () => {
  const { put, state } = await makeGroup();
  await put(newId(), {});
  const old = await state();
  const [row] = rows(old);
  await put(newId(), { cents: 600 });
  expect(await put(newId(), payment(row!, old.group.planRev))).toMatchObject({ status: 409, data: { error: 'plan_changed' } });
  expect(await put(newId(), payment(row!, (await state()).group.planRev))).toMatchObject({ status: 409, data: { error: 'plan_changed' } });
});

test('Nur die Notiz ändern lässt Haken stehen', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, {});
  const { group } = await state();
  await put(newId(), payment(rows(await state())[0]!, group.planRev));
  await edit(await find(id), { note: 'Pizza' });
  expect(rows(await state()).filter((r) => r.paidBy)).toHaveLength(1);
});

test('Zahler oder Beteiligte ändern rechnet neu, bezahltes Geld bleibt sichtbar', async () => {
  for (const change of [(ids: string[]) => ({ payer: ids[1]! }), (ids: string[]) => ({ participants: ids.slice(0, 2) })]) {
    const { ids, put, edit, find, state } = await makeGroup();
    const id = newId();
    await put(id, {});
    const before = await state();
    await put(newId(), payment(rows(before).find((r) => r.from === ids[2])!, before.group.planRev));
    await edit(await find(id), change(ids));
    const after = await state();
    expect(after.group.planRev).toBeGreaterThan(before.group.planRev);
    // Der Plan gleicht genau die Salden aus, in denen die Zahlung steckt.
    const open = balances(after.members, after.entries);
    for (const r of rows(after)) {
      open.set(r.from, open.get(r.from)! + r.cents);
      open.set(r.to, open.get(r.to)! - r.cents);
    }
    expect([...open.values()].every((cents) => cents === 0)).toBe(true);
  }
});

test('An einer Zahlung lassen sich weder Betrag noch Art ändern', async () => {
  const { put, edit, find, state } = await makeGroup();
  await put(newId(), {});
  const { group } = await state();
  const id = newId();
  await put(id, payment(rows(await state())[0]!, group.planRev));
  expect((await edit(await find(id), { cents: 1 })).status).toBe(400);
  expect((await edit(await find(id), { type: 'expense', planRev: null })).status).toBe(400);
});

test('Zahlung aus altem Plan wiederherstellen: kein Geld verschwindet', async () => {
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
  // B hat 10 € zu viel gezahlt. Der Plan muss das zeigen und keine weitere Zahlung von B fordern.
  expect(balances(s.members, s.entries).get(ids[1]!)).toBe(1000);
  expect(rows(s).some((r) => r.from === ids[1])).toBe(false);
  expect(rows(s).some((r) => r.to === ids[1])).toBe(true);
});

test('Zahlung aus altem Plan wiederherstellen, obwohl dieselbe Zeile anders abgehakt ist', async () => {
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
