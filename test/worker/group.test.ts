import { env } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { expect, test } from 'vitest';
import worker, { clientNetwork } from '../../src/worker/index';
import { newId, newKey } from '../../src/shared/key';
import { LIMITS, TIMES } from '../../src/shared/limits';
import { call, makeGroup, stubFor } from './helpers';

// ---------- Zugang ----------

test('Ohne oder mit falschem Schlüssel kommt niemand hinein', async () => {
  expect((await call(null, 'GET', '/group')).status).toBe(401);
  expect((await call('zu-kurz', 'GET', '/group')).status).toBe(401);
  expect(await call(newKey(), 'GET', '/group')).toMatchObject({ status: 404, data: { error: 'not_found' } });
});

test('Ein unbekannter Schlüssel legt nichts an', async () => {
  const key = newKey();
  await call(key, 'GET', '/group');
  await call(key, 'PATCH', '/group', { actor: null, name: 'x' });
  await runInDurableObject(await stubFor(key), async (_, state) => {
    expect(state.storage.sql.exec("SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_cf%' ESCAPE '\\'").toArray()).toEqual([]);
    expect(await state.storage.getAlarm()).toBeNull();
  });
});

test('Der Schlüssel wird nicht gespeichert', async () => {
  const { key } = await makeGroup();
  await runInDurableObject(await stubFor(key), (_, state) => {
    for (const table of ['group_info', 'members', 'entries', 'history']) {
      expect(JSON.stringify(state.storage.sql.exec(`SELECT * FROM ${table}`).toArray())).not.toContain(key);
    }
  });
});

test('Antworten werden nie zwischengespeichert', async () => {
  const { key } = await makeGroup();
  const { headers } = await call(key, 'GET', '/group');
  expect(headers.get('Cache-Control')).toBe('no-store');
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  expect((await call(key, 'DELETE', '/group')).status).toBe(405);
});

test('Limits greifen und zählen IPv6-Anschlüsse als Ganzes', async () => {
  const blocked = { limit: async () => ({ success: false }) };
  const request = () => new Request('https://deckel.test/api/v1/group', { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${newKey()}` } });
  for (const name of ['LIMIT_IP', 'LIMIT_CREATE', 'LIMIT_GROUP']) {
    expect((await worker.fetch(request() as never, { ...env, [name]: blocked } as Env)).status).toBe(429);
  }
  expect(clientNetwork('203.0.113.7')).toBe('203.0.113.7');
  expect(clientNetwork('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
  expect(clientNetwork('2001:db8::1')).toBe('2001:db8:0:0');
});

// ---------- Gruppe ----------

test('Anlegen, auch doppelt gesendet, ergibt genau eine Gruppe', async () => {
  const key = newKey();
  const body = { name: ' Silvester ', members: [{ id: newId(), name: 'Anna' }] };
  expect(await call(key, 'POST', '/group', body)).toMatchObject({ status: 201, data: { rev: 1, group: { name: 'Silvester' } } });
  expect(await call(key, 'POST', '/group', { ...body, name: 'Anders' })).toMatchObject({ status: 200, data: { rev: 1, group: { name: 'Silvester' } } });
});

test('Gruppe umbenennen', async () => {
  const { key, ids, state } = await makeGroup();
  expect((await call(key, 'PATCH', '/group', { actor: ids[0], name: 'Neujahr' })).status).toBe(200);
  expect((await state()).group.name).toBe('Neujahr');
  expect((await call(key, 'PATCH', '/group', { actor: newId(), name: 'Fremd' })).status).toBe(400);
});

test('Ungültige Eingaben werden abgelehnt', async () => {
  const { key, ids, put } = await makeGroup();
  const anna = { id: newId(), name: 'Anna' };
  for (const bad of [{}, { name: '', members: [anna] }, { name: 'x', members: [] }, { name: 'x', members: [anna, { ...anna, id: newId() }] }, 'kein json', { name: 'x', members: [anna], extra: 1 }]) {
    expect((await call(newKey(), 'POST', '/group', bad)).status, JSON.stringify(bad)).toBe(400);
  }
  for (const bad of [{ cents: 0 }, { cents: 1.5 }, { cents: LIMITS.cents + 1 }, { payer: newId() }, { participants: [] }, { participants: [ids[0]!, ids[0]!] },
    { note: 'x'.repeat(81) }, { deleted: true }, { planRev: 1 }, { type: 'payment' as const, participants: [ids[0]!], planRev: 1 }, { actor: newId() }]) {
    expect((await put(newId(), bad)).status, JSON.stringify(bad)).toBe(400);
  }
  expect((await call(key, 'PUT', '/entries/../group', {})).status).toBeGreaterThanOrEqual(400);
  expect((await call(key, 'POST', '/group', 'x'.repeat(LIMITS.bodyBytes + 1))).status).toBe(413);
});

test('Gelöschte Gruppe: 410 mit Name, dann wiederherstellen', async () => {
  const { key, ids, put } = await makeGroup();
  await put(newId(), {});
  expect((await call(key, 'PATCH', '/group', { actor: ids[0], deleted: true })).status).toBe(204);
  expect(await call(key, 'GET', '/group')).toMatchObject({ status: 410, data: { error: 'deleted', name: 'Silvester' } });
  await runInDurableObject(await stubFor(key), async (_, state) => {
    const due = (await state.storage.getAlarm())! - Date.now();
    expect(Math.abs(due - TIMES.restore)).toBeLessThan(TIMES.day);
  });
  expect((await put(newId(), {})).status).toBe(410);
  const back = await call(key, 'PATCH', '/group', { actor: ids[0], deleted: false });
  expect(back.status).toBe(200);
  expect(back.data.entries).toHaveLength(1);
});

test('Fristen: gelöscht nach 30 Tagen, ungenutzt nach 12 Monaten, vorher nicht', async () => {
  for (const [column, wait] of [['deleted_at', TIMES.restore], ['last_seen_at', TIMES.unused]] as const) {
    const { key } = await makeGroup();
    const stub = await stubFor(key);
    const age = (ms: number) => runInDurableObject(stub, async (_, state) => {
      state.storage.sql.exec(`UPDATE group_info SET ${column} = ?`, Date.now() - ms);
      await state.storage.setAlarm(Date.now() + 60_000);
    });
    await age(wait - TIMES.day);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await call(key, 'GET', '/group')).status).not.toBe(404);
    // Der Wecker hat sich selbst neu gestellt.
    await runInDurableObject(stub, async (_, state) => expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now()));

    await age(wait + 1000);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await call(key, 'GET', '/group')).status).toBe(404);
    await runInDurableObject(stub, async (_, state) => expect(await state.storage.getAlarm()).toBeNull());
  }
});

test('Öffnen verlängert die Frist', async () => {
  const { key, state } = await makeGroup();
  const stub = await stubFor(key);
  await runInDurableObject(stub, (_, s) => { s.storage.sql.exec('UPDATE group_info SET last_seen_at = 5'); });
  await state();
  await runInDurableObject(stub, (_, s) => {
    expect(s.storage.sql.exec<{ t: number }>('SELECT last_seen_at AS t FROM group_info').one().t).toBeGreaterThan(5);
  });
});

test('Texte: keine Zeilenumbrüche, keine unsichtbaren Namen', async () => {
  const { key, ids, put, find } = await makeGroup();
  expect((await call(key, 'PATCH', '/group', { actor: ids[0], name: '\u200b' })).status).toBe(400);
  expect((await call(key, 'PATCH', '/group', { actor: ids[0], name: 'A\u2028B\u2029C' })).data.group.name).toBe('A B C');
  const id = newId();
  await put(id, { note: 'Pizza\u2028Ben' });
  expect((await find(id)).note).toBe('Pizza Ben');
});

// ---------- Personen ----------

test('Beitreten, umbenennen, ausblenden', async () => {
  const { key, members, state } = await makeGroup(2);
  const id = newId();
  const put = (body: object) => call(key, 'PUT', `/members/${id}`, { actor: id, base: 0, name: 'Cem', hidden: false, ...body });
  expect(await put({ name: 'person 0' })).toMatchObject({ status: 409, data: { error: 'name_taken' } });
  expect((await put({})).status).toBe(200);
  expect((await put({})).data.rev).toBe(2); // doppelt gesendet
  expect((await put({ name: 'Dora' })).status).toBe(409); // andere Person mit derselben ID
  const cem = (await state()).members.find((m) => m.id === id)!;
  expect(cem).toMatchObject({ name: 'Cem', position: 2 });
  expect(await put({ name: 'Cemal', base: 1 })).toMatchObject({ status: 409, data: { error: 'stale' } });
  expect((await put({ name: 'Cemal', hidden: true, base: cem.rev })).status).toBe(200);
  expect((await state()).members.map((m) => [m.name, m.hidden])).toEqual([[members[0]!.name, false], [members[1]!.name, false], ['Cemal', true]]);
});

test('Namen, die gleich aussehen, gelten als gleich', async () => {
  const { key } = await makeGroup(1);
  const join = (name: string) => { const id = newId(); return call(key, 'PUT', `/members/${id}`, { actor: id, base: 0, name, hidden: false }); };
  expect((await join('J\u00f6rg')).status).toBe(200);
  for (const name of ['Jo\u0308rg', 'J\u00f6rg\u200b', 'Person\u00a00', '\u200fPerson 0']) expect(await join(name)).toMatchObject({ status: 409, data: { error: 'name_taken' } });
  expect((await join('\u200b')).status).toBe(400);
  const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}';
  expect((await join(family)).data.members.at(-1)!.name).toBe(family);
});

test('Höchstens 50 Personen, auch wenn zwei gleichzeitig beitreten', async () => {
  const { key } = await makeGroup(49);
  const join = (name: string) => { const id = newId(); return call(key, 'PUT', `/members/${id}`, { actor: id, base: 0, name, hidden: false }); };
  const results = await Promise.all([join('X'), join('Y')]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
});
