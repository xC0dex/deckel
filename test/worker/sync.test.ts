import { env } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { expect, test, vi } from 'vitest';
import worker from '../../src/worker/index';
import { newId, newKey } from '../../src/shared/key';
import { LIMITS } from '../../src/shared/limits';
import type { HistoryItem } from '../../src/shared/types';
import { call, connect, makeGroup, stubFor } from './helpers';

// ---------- Abgleich ----------

test('Delta enthält alles nach dem eigenen Stand, auch Gelöschtes', async () => {
  const { key, put, edit, find } = await makeGroup();
  const [a, b] = [newId(), newId()];
  await put(a, {});
  await put(b, {});
  await edit(await find(a), { deleted: true });
  const { data } = await call(key, 'GET', '/group?since=2');
  expect(data).toMatchObject({ since: 2, rev: 4, members: [] });
  expect(data.entries.map((e) => [e.id, e.deleted])).toEqual([[b, false], [a, true]]);
  expect((await call(key, 'GET', '/group?since=999')).data).toMatchObject({ since: 0, rev: 4 });
  expect((await call(key, 'GET', '/group?since=-1')).status).toBe(400);
});

test('Schreiben liefert den ganzen Rückstand mit', async () => {
  const { key, ids, put } = await makeGroup();
  await put(newId(), { note: 'von Anna' });
  const mine = newId();
  const { data } = await call(key, 'PUT', `/entries/${mine}?since=1`, {
    actor: ids[1], base: 0, type: 'expense', payer: ids[1], participants: ids, cents: 5, note: 'von Ben', at: 1, planRev: null, deleted: false,
  });
  expect(data.entries.map((e) => e.note)).toEqual(['von Anna', 'von Ben']);
});

test('Live: erst der Rückstand, dann jede Änderung lückenlos', async () => {
  const { key, put } = await makeGroup();
  const live = await connect(key);
  expect(live.response.status).toBe(101);
  expect(live.response.headers.get('Sec-WebSocket-Protocol')).toBe('deckel.v1');
  for (let i = 0; i < 5; i++) await put(newId(), {});
  await vi.waitFor(() => expect(live.messages).toHaveLength(6));
  let rev = 0;
  for (const m of live.messages) {
    expect(m.since).toBe(rev);
    rev = m.rev;
  }
  expect(live.messages[1]!.entries).toHaveLength(1);
});

test('Live: nicht ohne Schlüssel, nicht von fremden Seiten', async () => {
  const { key } = await makeGroup();
  expect((await connect('falsch')).response.status).toBe(401);
  expect((await connect(newKey())).response.status).toBe(404);
  const foreign = await worker.fetch(new Request('https://deckel.test/api/v1/live', {
    headers: { Upgrade: 'websocket', Origin: 'https://boese.test', 'Sec-WebSocket-Protocol': `deckel.v1, ${key}` },
  }) as never, env);
  expect(foreign.status).toBe(401);
});

test('Live: Nur das Lebenszeichen ist erlaubt, alles andere trennt', async () => {
  const { key } = await makeGroup();
  const [good, bad] = [await connect(key), await connect(key)];
  good.socket!.send('ping');
  bad.socket!.send('x');
  await vi.waitFor(() => expect(bad.closed()).toEqual({ code: 1008, reason: 'unexpected' }));
  expect(good.closed()).toBeNull();
});

test('Live: begrenzte Zahl an Verbindungen je Gruppe', async () => {
  const { key } = await makeGroup();
  const open = await Promise.all(Array.from({ length: LIMITS.sockets }, () => connect(key)));
  expect(open.every((c) => c.response.status === 101)).toBe(true);
  expect((await connect(key)).response.status).toBe(429);
  expect((await call(key, 'GET', '/group')).status).toBe(200);
  open[0]!.socket!.close(1000);
  await vi.waitFor(async () => expect((await connect(key)).response.status).toBe(101));
});

test('Live: Löschen der Gruppe trennt alle', async () => {
  const { key, ids } = await makeGroup();
  const live = await connect(key);
  await call(key, 'PATCH', '/group', { actor: ids[0], deleted: true });
  await vi.waitFor(() => expect(live.closed()).toEqual({ code: 4000, reason: 'deleted' }));
});

test('Verlauf: wer hat was gemacht, höchstens 500 Zeilen', async () => {
  const { key, ids, put } = await makeGroup();
  const id = newId();
  await put(id, { actor: ids[1]! });
  const { data } = await call<HistoryItem[]>(key, 'GET', '/history');
  expect(data.map((h) => [h.action, h.actor, h.target])).toEqual([['entry_added', ids[1], id], ['group_created', ids[0], null]]);

  await runInDurableObject(await stubFor(key), (_, state) => {
    state.storage.sql.exec('UPDATE group_info SET rev = 600');
    for (let rev = 3; rev <= 600; rev++) state.storage.sql.exec("INSERT INTO history VALUES (?, 0, NULL, 'entry_added', NULL)", rev);
  });
  await put(newId(), {});
  expect((await call<HistoryItem[]>(key, 'GET', '/history')).data).toHaveLength(LIMITS.history);
});
