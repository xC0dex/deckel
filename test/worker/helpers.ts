import { env, exports } from 'cloudflare:workers';
import { plan } from '../../src/core/settle';
import { newId, newKey } from '../../src/shared/key';
import type { ApiError, Delta, Entry, PutEntry } from '../../src/shared/types';

const BASE = 'https://deckel.test/api/v1';

export async function call<T = Delta>(key: string | null, method: string, path: string, body?: unknown) {
  const response = await exports.default.fetch(new Request(BASE + path, {
    method,
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }));
  const text = await response.text();
  return { status: response.status, headers: response.headers, data: (text ? JSON.parse(text) : null) as T & ApiError };
}

export async function stubFor(key: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const name = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  return env.GROUPS.get(env.GROUPS.idFromName(name));
}

/** Legt eine Gruppe mit n Personen an. */
export async function makeGroup(n = 3) {
  const key = newKey();
  const members = Array.from({ length: n }, (_, i) => ({ id: newId(), name: `Person ${i}` }));
  const created = await call(key, 'POST', '/group', { name: 'Silvester', members });
  if (created.status !== 201) throw new Error(`Anlegen fehlgeschlagen: ${created.status}`);
  const ids = members.map((m) => m.id);

  const put = (id: string, value: Partial<PutEntry>) => call(key, 'PUT', `/entries/${id}`, {
    actor: ids[0], base: 0, type: 'expense', payer: ids[0], participants: ids, cents: 3000, note: '', at: 1000, planRev: null, deleted: false, ...value,
  });
  /** Ändert einen Eintrag so, wie es die App tut: ganzer Inhalt plus Basisstand. */
  const edit = ({ id, rev, ...values }: Entry, change: Partial<Entry>, base = rev) => put(id, { ...values, ...change, base });
  const state = async () => (await call(key, 'GET', '/group')).data;
  const find = async (id: string) => (await state()).entries.find((e) => e.id === id)!;
  return { key, ids, members, put, edit, state, find };
}

/** Öffnet eine Live-Verbindung und sammelt alles, was ankommt. */
export async function connect(key: string, since = 0) {
  const response = await exports.default.fetch(new Request(`${BASE}/live?since=${since}`, {
    headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': `deckel.v1, ${key}` },
  }));
  const socket = response.webSocket;
  const messages: Delta[] = [];
  let closed: { code: number; reason: string } | null = null;
  if (socket) {
    socket.addEventListener('message', (e) => { if (e.data !== 'pong') messages.push(JSON.parse(e.data as string) as Delta); });
    socket.addEventListener('close', (e) => { closed = { code: e.code, reason: e.reason }; });
    socket.accept();
  }
  return { response, socket, messages, closed: () => closed };
}

export const rows = (s: Delta) => plan(s.members, s.entries, s.group.planRev);
export const payment = (row: { from: string; to: string; cents: number }, planRev: number) =>
  ({ type: 'payment' as const, payer: row.from, participants: [row.to], cents: row.cents, planRev });
