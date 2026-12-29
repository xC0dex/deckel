import { runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { FOREIGN_CODES } from '../../src/shared/currency';
import { newId, newKey } from '../../src/shared/key';
import { call, makeGroup, payment, rows, stubFor } from './helpers';

const original = { currency: 'DKK' as const, amount: 35000, rate: 7.4756 };
afterEach(() => { vi.unstubAllGlobals(); });

test('Original amount and rate stay with the entry and can be changed', async () => {
  const { put, edit, find } = await makeGroup();
  const id = newId();
  expect((await put(id, { cents: 4682, original })).status).toBe(200);
  expect(await find(id)).toMatchObject({ cents: 4682, original });
  await edit(await find(id), { cents: 5000, original: null });
  expect(await find(id)).toMatchObject({ cents: 5000, original: null });
});

test('Same euro amount, different currency: saved, but ticks remain', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, { cents: 4682, original });
  const { group } = await state();
  await put(newId(), payment(rows(await state())[0]!, group.planRev));
  await edit(await find(id), { original: null });
  expect((await find(id)).original).toBeNull();
  expect(rows(await state()).filter((r) => r.paidBy)).toHaveLength(1);
});

test('The bank fee is part of the euro amount and stays with the entry', async () => {
  const { put, edit, find } = await makeGroup();
  const id = newId();
  expect((await put(id, { cents: 4764, original: { ...original, fee: 175 } })).status).toBe(200);
  expect((await find(id)).original).toEqual({ ...original, fee: 175 });
  await edit(await find(id), { original: { ...original, fee: 176 } });
  expect((await find(id)).original?.fee).toBe(176);
  await edit(await find(id), { cents: 4682, original });
  expect((await find(id)).original).toEqual(original);
  for (const [cents, fee] of [[4682, 175], [4682, 0], [4682, -1], [4764, 175.5], [4764, '175'], [9364, 10_000]] as const) {
    expect((await put(newId(), { cents, original: { ...original, fee: fee as number } })).status, String(fee)).toBe(400);
  }
});

test('Mismatches are rejected', async () => {
  const { ids, put, state } = await makeGroup();
  for (const [cents, bad] of [
    [4683, original], [4682, { ...original, currency: 'EUR' }], [4682, { ...original, currency: 'XXX' }],
    [4682, { ...original, rate: 0 }], [4682, { ...original, rate: '7.4756' }], [4682, { ...original, amount: 1.5 }], [4682, { ...original, extra: 1 }],
  ] as const) expect((await put(newId(), { cents, original: bad as typeof original })).status, JSON.stringify(bad)).toBe(400);
  const { group } = await state();
  expect((await put(newId(), { ...payment({ from: ids[0]!, to: ids[1]!, cents: 4682 }, group.planRev), original })).status).toBe(400);
});

test('Currencies without decimals: whole amounts only, above the euro limit', async () => {
  const { put, find } = await makeGroup();
  const id = newId();
  const rupiah = { currency: 'IDR' as const, amount: 250_000_000, rate: 19709.66 };
  expect((await put(id, { cents: 12684, original: rupiah })).status).toBe(200);
  expect(await find(id)).toMatchObject({ cents: 12684, original: rupiah });
  expect((await put(newId(), { cents: 9, original: { currency: 'JPY', amount: 1550, rate: 173.21 } })).status).toBe(400);
  expect((await put(newId(), { cents: 25_000_000, original: { currency: 'USD', amount: 250_000_000, rate: 10 } })).status).toBe(400);
});

test('A group from before currencies migrates on open and keeps everything', async () => {
  const { key, put, find } = await makeGroup();
  const old = newId();
  await put(old, { cents: 3000, note: 'Pizza' });
  await runInDurableObject(await stubFor(key), (_, { storage }) => {
    storage.sql.exec('ALTER TABLE entries DROP COLUMN original');
    storage.sql.exec('UPDATE group_info SET schema_version = 1');
  });
  expect(await find(old)).toMatchObject({ cents: 3000, note: 'Pizza', original: null });
  const id = newId();
  await put(id, { cents: 4682, original });
  expect((await find(id)).original).toEqual(original);
});

const answer = (body: string, status = 200) => vi.stubGlobal('fetch', async () => new Response(body, { status }));

test('Reads the ECB rates', async () => {
  answer("<Cube time='2026-12-23'><Cube currency='USD' rate='1.0678'/><Cube currency='DKK' rate='7.4756'/><Cube currency='SEK' rate='11.2235'/></Cube>");
  expect(await call(newKey(), 'GET', '/rates')).toMatchObject({ status: 200, data: { DKK: 7.4756, SEK: 11.2235 } });
  expect((await call(null, 'GET', '/rates')).status).toBe(401);
});

test('Reads the rate of every offered currency', async () => {
  answer(`<Cube>${FOREIGN_CODES.map((code, i) => `<Cube currency='${code}' rate='${i + 1}.5'/>`).join('')}</Cube>`);
  expect((await call(newKey(), 'GET', '/rates')).data).toEqual(Object.fromEntries(FOREIGN_CODES.map((code, i) => [code, i + 1.5])));
});

test('If the ECB is down, an error is returned instead of wrong rates', async () => {
  for (const [body, status] of [['', 503], ['<html>Wartung</html>', 200]] as const) {
    answer(body, status);
    expect((await call(newKey(), 'GET', '/rates')).status).toBe(500);
  }
});
