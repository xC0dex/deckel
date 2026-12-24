import { exports } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { flushOthers, Session, TIMING } from '../../src/app/session';
import { createStorage, type KeyValue } from '../../src/app/storage';
import type { Delta } from '../../src/shared/types';
import { call, makeGroup, payment, rows, stubFor } from './helpers';

/** Die echte App-Logik gegen den echten Server, dazwischen ein Netz mit Störungen. */
const net = { down: false, loseNextAnswer: false, delay: 0, answer: 0, deaf: false, puts: 0 };
const usual = { ...TIMING };
const ORIGIN = 'https://deckel.test';

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static CONNECTING = 0;
  readyState = 0;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  static all: FakeSocket[] = [];
  private inner: WebSocket | null = null;

  constructor(url: string, protocols: string[]) {
    super();
    FakeSocket.all.push(this);
    void this.open(url.replace(/^ws/, 'http'), protocols);
  }
  private async open(url: string, protocols: string[]) {
    if (net.down) return this.end();
    if (net.deaf) return; // Verbindung hängt: kein Fehler, keine Antwort
    const response = await exports.default.fetch(new Request(url, { headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': protocols.join(', ') } }));
    this.inner = response.webSocket;
    if (!this.inner) return this.end();
    this.readyState = 1;
    this.inner.addEventListener('message', (e) => { if (!net.down && !net.deaf) this.onmessage?.({ data: e.data }); });
    this.inner.addEventListener('close', () => this.end());
    this.inner.accept();
  }
  private end() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.(), 0);
  }
  send(data: string) { if (!net.down) this.inner?.send(data); }
  close() { this.inner?.close(1000); this.readyState = 3; }
  /** Netz bricht ab. */
  cut() { this.inner?.close(1000); this.end(); }
}

const sessions: Session[] = [];
beforeEach(() => {
  Object.assign(net, { down: false, loseNextAnswer: false, delay: 0, answer: 0, deaf: false, puts: 0 });
  Object.assign(TIMING, usual, { firstRetry: 100 });
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (net.down) throw new TypeError('Netz weg');
    if (init.method === 'PUT') net.puts++;
    if (net.answer) return Response.json({ error: net.answer === 429 ? 'rate_limited' : 'internal' }, { status: net.answer });
    const response = await exports.default.fetch(new Request(ORIGIN + path, { method: init.method!, headers: init.headers!, body: init.body ?? null } as RequestInit));
    if (net.delay) await new Promise((done) => setTimeout(done, net.delay));
    const copy = new Response(await response.text() || null, { status: response.status });
    if (net.loseNextAnswer) {
      net.loseNextAnswer = false;
      throw new TypeError('Antwort verloren');
    }
    return copy;
  });
});
afterEach(() => {
  sessions.splice(0).forEach((s) => s.stop());
  vi.unstubAllGlobals();
});

function memory(): KeyValue {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}
function open(key: string, store = memory()) {
  const session = new Session(key, createStorage(() => store), ORIGIN);
  sessions.push(session);
  session.start();
  return session;
}
const expense = (ids: string[], note = '') => ({ payer: ids[0]!, participants: ids, cents: 3000, note });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const until = (check: () => unknown) => vi.waitFor(() => { if (!check()) throw new Error('noch nicht'); }, { timeout: 4000, interval: 10 });
const all = (s: Session) => ({ since: 0, ...s.snapshot! }) as Delta;

test('Zwei Geräte sehen Änderungen des anderen live', async () => {
  const { key, ids } = await makeGroup();
  const [anna, ben] = [open(key), open(key)];
  await until(() => anna.live && ben.live);
  anna.add(ids[0]!, { payer: ids[0]!, participants: ids, cents: 3000, note: 'Pizza' });
  await until(() => ben.snapshot!.entries.length === 1 && anna.snapshot!.entries.length === 1);
  expect(anna.pending).toEqual([]);
  expect(ben.snapshot).toEqual(anna.snapshot);
});

test('Offline eingetragen: bleibt erhalten, kommt später genau einmal an', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const first = open(key, store);
  await until(() => first.live);
  net.down = true;
  FakeSocket.all.forEach((s) => s.cut());
  first.add(ids[0]!, { payer: ids[0]!, participants: ids, cents: 3000, note: 'im Tunnel' });
  await until(() => first.offline);
  expect(first.pending).toHaveLength(1);
  first.stop();

  // App neu gestartet, Netz wieder da.
  net.down = false;
  const second = open(key, store);
  expect(second.pending).toHaveLength(1);
  await until(() => second.pending.length === 0);
  expect((await state()).entries.map((e) => e.note)).toEqual(['im Tunnel']);
});

test('Antwort verloren: erneutes Senden bucht nicht doppelt', async () => {
  const { key, ids, state } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  net.loseNextAnswer = true;
  session.add(ids[0]!, { payer: ids[0]!, participants: ids, cents: 3000, note: '' });
  await until(() => session.pending.length === 0);
  expect((await state()).entries).toHaveLength(1);
});

test('Lücke in den Nachrichten: der Rückstand wird geholt, nichts geht verloren', async () => {
  const { key, put, state } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  const before = session.snapshot!;
  await put('A'.repeat(16), { note: 'verpasst' });
  await put('B'.repeat(16), { note: 'angekommen' });
  await until(() => session.rev === 3);
  // Stand von vorher, und nur die zweite Nachricht kommt an.
  session.snapshot = before;
  const { data } = await call(key, 'GET', '/group?since=2');
  session.apply(data, null);
  await until(() => session.rev === 3);
  expect(all(session)).toEqual(await state());
});

test('Verspätete alte Antwort überschreibt keinen neueren Stand', async () => {
  const { key, put } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  const { data: old } = await call(key, 'GET', '/group');
  await put('A'.repeat(16), {});
  await until(() => session.rev === 2);
  session.apply(old, 0);
  expect(session.rev).toBe(2);
});

test('Abgelehnte Ausgabe bleibt sichtbar, die anderen laufen weiter', async () => {
  const { key, ids, state } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  session.add(ids[0]!, { payer: 'X'.repeat(16), participants: ids, cents: 1, note: 'kaputt' });
  session.add(ids[0]!, { payer: ids[0]!, participants: ids, cents: 2, note: 'gut' });
  await until(() => session.pending.length === 1 && session.pending[0]!.failed);
  expect(session.pending[0]).toMatchObject({ failed: 'invalid', value: { note: 'kaputt' } });
  expect((await state()).entries.map((e) => e.note)).toEqual(['gut']);
  session.discard(session.pending[0]!.id);
  expect(session.pending).toEqual([]);
});

test('Verbindung bricht ab: App verbindet sich neu und holt Verpasstes', async () => {
  const { key, put } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  FakeSocket.all.forEach((s) => s.cut());
  await put('A'.repeat(16), {});
  await until(() => session.live && session.rev === 2);
  expect(FakeSocket.all.length).toBeGreaterThan(1);
});

test('Gelöschte und unbekannte Gruppe: Grund ist bekannt, keine Dauerversuche', async () => {
  const { key, ids } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  await call(key, 'PATCH', '/group', { actor: ids[0], deleted: true });
  await until(() => session.problem);
  expect(session.problem).toMatchObject({ error: 'deleted', name: 'Silvester' });
  const attempts = FakeSocket.all.length;
  await new Promise((done) => setTimeout(done, 1200));
  expect(FakeSocket.all).toHaveLength(attempts);

  const unknown = open('Z'.repeat(22));
  await until(() => unknown.problem?.error === 'not_found');
});

test('Zwei haken gleichzeitig ab, danach haben beide denselben Stand', async () => {
  const { key, ids, put } = await makeGroup();
  await put('A'.repeat(16), {});
  const [anna, ben] = [open(key), open(key)];
  await until(() => anna.live && ben.live);
  const row = rows(all(anna))[0]!;
  const tick = (s: Session, id: string) => s.send('PUT', `/entries/${id}`, {
    ...payment(row, s.snapshot!.group.planRev), actor: ids[0], base: 0, note: '', at: 1, deleted: false,
  });
  const results = await Promise.all([tick(anna, 'B'.repeat(16)), tick(ben, 'C'.repeat(16))]);
  expect(results.every((r) => r.ok)).toBe(true);
  await until(() => anna.rev === 3 && ben.rev === 3);
  expect(anna.snapshot).toEqual(ben.snapshot);
  expect(rows(all(ben)).filter((r) => r.paidBy)).toHaveLength(1);
});

// ---------- Rückgängig direkt nach dem Eintragen ----------

test('Rückgängig, während die Ausgabe noch unterwegs ist: am Ende ist sie weg', async () => {
  const { key, ids, state } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  net.delay = 150;
  const id = session.add(ids[0]!, expense(ids))!;
  await pause(30); // Der Server hat gebucht, die Antwort ist noch unterwegs.
  await session.undoAdd(ids[0]!, id);
  expect(session.waiting).toEqual([]);
  expect(session.entries).toEqual([]);
  await until(() => session.pending.length === 0);
  expect((await state()).entries.map((e) => e.deleted)).toEqual([true]);
});

test('Rückgängig, nachdem die Antwort verloren ging, auch nach einem Neustart der App', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const first = open(key, store);
  await until(() => first.live);
  net.loseNextAnswer = true;
  const id = first.add(ids[0]!, expense(ids))!;
  await until(() => !net.loseNextAnswer);
  net.down = true;
  await first.undoAdd(ids[0]!, id);
  first.stop();
  net.down = false;
  const second = open(key, store);
  await until(() => second.live && second.pending.length === 0);
  expect((await state()).entries.map((e) => e.deleted)).toEqual([true]);
});

test('Rückgängig vor dem ersten Senden: der Server erfährt nichts davon', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const session = new Session(key, createStorage(() => store), ORIGIN);
  session.problem = { error: 'offline' }; // sendet nicht
  const id = session.add(ids[0]!, expense(ids))!;
  await session.undoAdd(ids[0]!, id);
  expect(session.pending).toEqual([]);
  expect((await state()).entries).toEqual([]);
});

test('Rückgängig löscht keine Änderung, die jemand anderes inzwischen gemacht hat', async () => {
  const { key, ids, edit, find } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  const id = session.add(ids[0]!, expense(ids))!;
  await until(() => session.pending.length === 0);
  await edit(await find(id), { cents: 5555 });
  expect(await session.undoAdd(ids[0]!, id)).toMatchObject({ ok: false, error: 'stale' });
  expect(await find(id)).toMatchObject({ cents: 5555, deleted: false });
});

// ---------- Störungen ----------

test('Serverfehler: Pausen werden länger, auch mit vielen Wartenden', async () => {
  const { key, ids } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  net.answer = 500;
  for (let i = 0; i < 5; i++) session.add(ids[0]!, expense(ids, `${i}`));
  await pause(1000);
  expect(net.puts).toBeLessThanOrEqual(6);
  net.answer = 0;
  await until(() => session.pending.length === 0);
});

test('Zu viele Anfragen: erst einmal gar kein Versuch mehr', async () => {
  const { key, ids } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  net.answer = 429;
  session.add(ids[0]!, expense(ids));
  await pause(100);
  session.add(ids[0]!, expense(ids));
  session.wake();
  await pause(400);
  expect(net.puts).toBe(1);
});

test('Speicher voll: abgelehnte Ausgabe wird nicht endlos gesendet', async () => {
  const { key, ids } = await makeGroup();
  const store = memory();
  const session = open(key, store);
  await until(() => session.live);
  const set = store.setItem;
  session.add(ids[0]!, { ...expense(ids), payer: 'X'.repeat(16) });
  store.setItem = () => { throw new Error('voll'); };
  await until(() => session.pending[0]?.failed);
  await pause(200);
  expect(net.puts).toBe(1);
  store.setItem = set;
});

test('Verbindungsaufbau hängt: nach der Frist folgt ein neuer Versuch', async () => {
  const { key } = await makeGroup();
  TIMING.openWithin = 100;
  net.deaf = true;
  const session = open(key);
  await until(() => FakeSocket.all.length >= 2);
  net.deaf = false;
  await until(() => session.live);
});

test('Tote Verbindung ohne Fehlermeldung: das Lebenszeichen deckt sie auf', async () => {
  const { key, put } = await makeGroup();
  Object.assign(TIMING, { pingEvery: 80, pongWithin: 80, openWithin: 200 });
  const session = open(key);
  await until(() => session.live);
  await pause(250);
  expect(FakeSocket.all).toHaveLength(1); // Antworten kommen, also bleibt sie stehen.
  net.deaf = true;
  await put('A'.repeat(16), {});
  await until(() => !session.live);
  net.deaf = false;
  await until(() => session.live && session.rev === 2);
});

test('Server auf älteren Stand zurückgesetzt: das Gerät übernimmt ihn', async () => {
  const { key, put, state } = await makeGroup();
  const store = memory();
  const first = open(key, store);
  await put('A'.repeat(16), {});
  await until(() => first.rev === 2);
  first.stop();
  await runInDurableObject(await stubFor(key), (_, s) => {
    s.storage.sql.exec('DELETE FROM entries');
    s.storage.sql.exec('UPDATE group_info SET rev = 1, plan_rev = 1');
  });
  const second = open(key, store);
  await until(() => second.live);
  expect(all(second)).toEqual(await state());
});

test('Zwei Fenster mit demselben Speicher verlieren nichts', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const [one, two] = [open(key, store), open(key, store)];
  await until(() => one.live && two.live);
  one.add(ids[0]!, expense(ids, 'eins'));
  two.add(ids[0]!, expense(ids, 'zwei'));
  await until(() => one.pending.length === 0 && two.pending.length === 0);
  expect((await state()).entries.map((e) => e.note).sort()).toEqual(['eins', 'zwei']);
});

test('Wartendes aus Gruppen, die gerade nicht offen sind, wird auch gesendet', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const storage = createStorage(() => store);
  storage.saveGroup({ key, name: 'Silvester', me: ids[0]! });
  net.down = true;
  new Session(key, storage, ORIGIN).add(ids[0]!, expense(ids));
  await pause(20);
  net.down = false;
  await flushOthers(storage, ORIGIN, null).send();
  expect((await state()).entries).toHaveLength(1);
  expect(storage.pending(key)).toEqual([]);
});

test('Wartendes aus anderen Gruppen: nach einem Serverfehler folgen weitere Versuche', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  const storage = createStorage(() => store);
  storage.saveGroup({ key, name: 'Silvester', me: ids[0]! });
  net.answer = 500;
  new Session(key, storage, ORIGIN).add(ids[0]!, expense(ids));
  TIMING.othersEvery = 100;
  TIMING.firstRetry = 10;
  const others = flushOthers(storage, ORIGIN, null);
  await others.send();
  expect(storage.pending(key)).toHaveLength(1);
  net.answer = 0;
  await until(() => storage.pending(key).length === 0);
  others.stop();
  expect((await state()).entries).toHaveLength(1);
});

test('Nur die Live-Verbindung ist blockiert: Wartendes geht trotzdem hinaus', async () => {
  const { key, ids, state } = await makeGroup();
  const store = memory();
  net.down = true;
  new Session(key, createStorage(() => store), ORIGIN).add(ids[0]!, expense(ids));
  await pause(20);
  net.down = false;
  net.deaf = true;
  TIMING.openWithin = 50;
  const session = open(key, store);
  await until(() => session.pending.length === 0);
  expect(session.live).toBe(false);
  expect((await state()).entries).toHaveLength(1);
});

test('Rückgängig nach einer Ablehnung: nichts Unsichtbares bleibt liegen', async () => {
  const { key, ids } = await makeGroup();
  const store = memory();
  const session = open(key, store);
  await until(() => session.live);
  const id = session.add(ids[0]!, { ...expense(ids), payer: 'X'.repeat(16) })!;
  await until(() => session.pending[0]?.failed);
  await session.undoAdd(ids[0]!, id);
  expect(session.pending).toEqual([]);

  // Ein Gerät, auf dem es schon liegt, räumt es beim nächsten Öffnen weg.
  session.stop();
  const storage = createStorage(() => store);
  session.add(ids[0]!, { ...expense(ids), payer: 'X'.repeat(16) });
  await until(() => storage.pending(key)[0]?.failed);
  storage.changePending(key, (list) => list.map((p) => ({ ...p, undone: true as const })));
  const second = open(key, store);
  await until(() => second.pending.length === 0);
});

test('Rückgängig klappt auch, wenn der Server die Notiz bereinigt', async () => {
  const { key, ids, find } = await makeGroup();
  const session = open(key);
  await until(() => session.live);
  const id = session.add(ids[0]!, expense(ids, '\u202aPizza\tAnna\u202c'))!;
  await until(() => session.pending.length === 0);
  expect(await session.undoAdd(ids[0]!, id)).toMatchObject({ ok: true });
  expect(await find(id)).toMatchObject({ note: 'Pizza Anna', deleted: true });
});
