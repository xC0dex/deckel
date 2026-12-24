import { runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { newId, newKey } from '../../src/shared/key';
import { call, makeGroup, payment, rows, stubFor } from './helpers';

const original = { currency: 'DKK' as const, amount: 35000, rate: 7.4756 };
afterEach(() => { vi.unstubAllGlobals(); });

test('Originalbetrag und Kurs bleiben am Eintrag und lassen sich ändern', async () => {
  const { put, edit, find } = await makeGroup();
  const id = newId();
  expect((await put(id, { cents: 4682, original })).status).toBe(200);
  expect(await find(id)).toMatchObject({ cents: 4682, original });
  await edit(await find(id), { cents: 5000, original: null });
  expect(await find(id)).toMatchObject({ cents: 5000, original: null });
});

test('Gleicher Euro-Betrag, andere Währung: gespeichert, aber Haken bleiben', async () => {
  const { put, edit, find, state } = await makeGroup();
  const id = newId();
  await put(id, { cents: 4682, original });
  const { group } = await state();
  await put(newId(), payment(rows(await state())[0]!, group.planRev));
  await edit(await find(id), { original: null });
  expect((await find(id)).original).toBeNull();
  expect(rows(await state()).filter((r) => r.paidBy)).toHaveLength(1);
});

test('Unpassendes wird abgelehnt', async () => {
  const { ids, put, state } = await makeGroup();
  for (const [cents, bad] of [
    [4683, original], [4682, { ...original, currency: 'EUR' }], [4682, { ...original, currency: 'XXX' }],
    [4682, { ...original, rate: 0 }], [4682, { ...original, rate: '7.4756' }], [4682, { ...original, amount: 1.5 }], [4682, { ...original, extra: 1 }],
  ] as const) expect((await put(newId(), { cents, original: bad as typeof original })).status, JSON.stringify(bad)).toBe(400);
  const { group } = await state();
  expect((await put(newId(), { ...payment({ from: ids[0]!, to: ids[1]!, cents: 4682 }, group.planRev), original })).status).toBe(400);
});

test('Gruppe aus der Zeit vor den Währungen stellt sich beim Öffnen um und behält alles', async () => {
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

test('Kurse der EZB lesen', async () => {
  answer("<Cube time='2026-12-23'><Cube currency='USD' rate='1.0678'/><Cube currency='DKK' rate='7.4756'/><Cube currency='SEK' rate='11.2235'/></Cube>");
  expect(await call(newKey(), 'GET', '/rates')).toMatchObject({ status: 200, data: { DKK: 7.4756, SEK: 11.2235 } });
  expect((await call(null, 'GET', '/rates')).status).toBe(401);
});

test('Ist die EZB gestört, kommt ein Fehler statt falscher Kurse', async () => {
  for (const [body, status] of [['', 503], ['<html>Wartung</html>', 200]] as const) {
    answer(body, status);
    expect((await call(newKey(), 'GET', '/rates')).status).toBe(500);
  }
});
