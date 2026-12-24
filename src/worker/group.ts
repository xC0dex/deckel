/** Eine Gruppe mit eigener Datenbank. Alle Änderungen laufen hier nacheinander durch. */
import { DurableObject } from 'cloudflare:workers';
import { plan } from '../core/settle';
import type { Original } from '../shared/currency';
import { isId } from '../shared/key';
import { LIMITS, PROTOCOL, TIMES } from '../shared/limits';
import type { Action, Delta, Entry, HistoryItem, Member } from '../shared/types';
import { InvalidInput, parseCreateGroup, parsePatchGroup, parsePutEntry, parsePutMember, sameName } from '../shared/validate';
import { fail } from './respond';

const SCHEMA = `
CREATE TABLE group_info (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  schema_version INTEGER NOT NULL,
  name TEXT NOT NULL,
  rev INTEGER NOT NULL,
  plan_rev INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  hidden INTEGER NOT NULL,
  rev INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense', 'payment')),
  payer_id TEXT NOT NULL,
  participants TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  note TEXT NOT NULL,
  at INTEGER NOT NULL,
  plan_rev INTEGER,
  deleted INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  original TEXT
) WITHOUT ROWID;
CREATE INDEX entries_rev ON entries (rev);
CREATE UNIQUE INDEX one_tick ON entries (plan_rev, payer_id, participants) WHERE type = 'payment' AND deleted = 0;
CREATE TABLE history (
  rev INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_id TEXT
);`;

const SCHEMA_VERSION = 2;
/** Schritte für bestehende Gruppen: Der erste führt von Version 1 zu 2. Diese Liste wächst nur. */
const MIGRATIONS = ['ALTER TABLE entries ADD COLUMN original TEXT'];

type Info = {
  schema_version: number; name: string; rev: number; plan_rev: number;
  created_at: number; last_seen_at: number; deleted_at: number | null;
};
type MemberRow = { id: string; name: string; position: number; hidden: number; rev: number };
type EntryRow = {
  id: string; type: Entry['type']; payer_id: string; participants: string; amount_cents: number;
  note: string; at: number; plan_rev: number | null; deleted: number; rev: number; original: string | null;
};

const toMember = (r: MemberRow): Member => ({ ...r, hidden: r.hidden === 1 });
const toEntry = (r: EntryRow): Entry => ({
  id: r.id, type: r.type, payer: r.payer_id, participants: JSON.parse(r.participants) as string[],
  cents: r.amount_cents, original: r.original === null ? null : JSON.parse(r.original) as Original, note: r.note, at: r.at, planRev: r.plan_rev, deleted: r.deleted === 1, rev: r.rev,
});

export class Group extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Lebenszeichen beantwortet die Laufzeit selbst, ohne die Gruppe zu wecken.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(request: Request): Promise<Response> {
    try {
      return await this.route(request);
    } catch (error) {
      if (error instanceof InvalidInput || error instanceof SyntaxError) return fail(400, 'invalid');
      throw error;
    }
  }

  private async route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const since = parseSince(url.searchParams.get('since'));
    const [, resource, id, ...rest] = url.pathname.split('/');
    const route = `${request.method} ${resource}${id === undefined ? '' : '/:id'}`;
    if (rest.length > 0 || (id !== undefined && !isId(id))) return fail(404, 'not_found');

    // Erst den Inhalt lesen, dann den Stand. Ab hier wartet nichts mehr, also kann keine andere
    // Anfrage zwischen Prüfen und Schreiben rutschen.
    const body: unknown = request.method === 'GET' ? null : await request.json();
    if (route === 'POST group') return this.create(parseCreateGroup(body));

    const info = this.info();
    if (!info) return fail(404, 'not_found');
    if (route === 'PATCH group') return this.patch(info, parsePatchGroup(body), since);
    if (info.deleted_at !== null) {
      return fail(410, 'deleted', { name: info.name, until: info.deleted_at + TIMES.restore });
    }

    switch (route) {
      case 'GET group':
        this.seen(info);
        return Response.json(this.delta(since));
      case 'GET live':
        this.seen(info);
        return this.openLive(request, since);
      case 'GET history':
        return Response.json(this.history());
      case 'PUT members/:id':
        return this.putMember(info, id!, parsePutMember(body), since);
      case 'PUT entries/:id':
        return this.putEntry(info, id!, parsePutEntry(body, Date.now()), since);
      default:
        return fail(404, 'not_found');
    }
  }

  // ---------- Lesen ----------

  /** null, wenn es die Gruppe nicht gibt. Legt dabei nichts an. */
  private info(): Info | null {
    const exists = this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'group_info'").toArray();
    if (exists.length === 0) return null;
    const info = this.sql.exec<Info>('SELECT * FROM group_info').one();
    if (info.schema_version < SCHEMA_VERSION) this.migrate(info.schema_version);
    return info;
  }

  private migrate(from: number) {
    this.ctx.storage.transactionSync(() => {
      for (const step of MIGRATIONS.slice(from - 1)) this.sql.exec(step);
      this.sql.exec('UPDATE group_info SET schema_version = ?', SCHEMA_VERSION);
    });
  }

  private members(since = 0): Member[] {
    return this.sql.exec<MemberRow>('SELECT * FROM members WHERE rev > ? ORDER BY position', since).toArray().map(toMember);
  }

  private entries(since = 0): Entry[] {
    return this.sql.exec<EntryRow>('SELECT * FROM entries WHERE rev > ? ORDER BY rev', since).toArray().map(toEntry);
  }

  private entry(id: string): Entry | null {
    const [row] = this.sql.exec<EntryRow>('SELECT * FROM entries WHERE id = ?', id).toArray();
    return row ? toEntry(row) : null;
  }

  /** Alle Änderungen nach since. Kennt das Gerät einen Stand, den es hier nicht gibt, bekommt es alles. */
  private delta(since: number): Delta {
    const info = this.info()!;
    const from = since > info.rev ? 0 : since;
    return {
      since: from,
      rev: info.rev,
      group: { name: info.name, planRev: info.plan_rev, createdAt: info.created_at },
      members: this.members(from),
      entries: this.entries(from),
    };
  }

  private history(): HistoryItem[] {
    return this.sql.exec<{ [K in keyof HistoryItem]: HistoryItem[K] }>(
      'SELECT rev, at, actor_id AS actor, action, target_id AS target FROM history ORDER BY rev DESC',
    ).toArray();
  }

  // ---------- Ändern ----------

  /** Führt eine Änderung mit dem nächsten rev aus, ganz oder gar nicht, und meldet sie allen Geräten. */
  private commit(info: Info, actor: string | null, action: Action, target: string | null, edit: (rev: number) => void) {
    const rev = info.rev + 1;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('UPDATE group_info SET rev = ?', rev);
      this.sql.exec('INSERT INTO history VALUES (?, ?, ?, ?, ?)', rev, Date.now(), actor, action, target);
      this.sql.exec('DELETE FROM history WHERE rev <= ?', rev - LIMITS.history);
      edit(rev);
    });
    if (action !== 'group_deleted') this.broadcast(JSON.stringify(this.delta(info.rev)));
  }

  private async create(input: ReturnType<typeof parseCreateGroup>): Promise<Response> {
    const existing = this.info();
    // Wiederholung nach Netzabbruch: Die Gruppe steht schon, also nur den Stand liefern.
    if (existing) {
      return existing.deleted_at === null ? Response.json(this.delta(0))
        : fail(410, 'deleted', { name: existing.name, until: existing.deleted_at + TIMES.restore });
    }
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(SCHEMA);
      this.sql.exec('INSERT INTO group_info VALUES (1, ?, ?, 1, 1, ?, ?, NULL)', SCHEMA_VERSION, input.name, now, now);
      input.members.forEach((m, position) =>
        this.sql.exec('INSERT INTO members VALUES (?, ?, ?, 0, 1)', m.id, m.name, position));
      this.sql.exec("INSERT INTO history VALUES (1, ?, ?, 'group_created', NULL)", now, input.members[0]!.id);
    });
    await this.ctx.storage.setAlarm(now + TIMES.unused);
    return Response.json(this.delta(0), { status: 201 });
  }

  private async patch(info: Info, input: ReturnType<typeof parsePatchGroup>, since: number): Promise<Response> {
    this.checkActor(input.actor);
    const now = Date.now();
    if (input.deleted === true) {
      if (info.deleted_at === null) {
        this.commit(info, input.actor, 'group_deleted', null, () => this.sql.exec('UPDATE group_info SET deleted_at = ?', now));
        await this.ctx.storage.setAlarm(now + TIMES.restore);
        this.closeAll('deleted');
      }
      return new Response(null, { status: 204 });
    }
    if (input.deleted === false) {
      if (info.deleted_at !== null) {
        this.commit(info, input.actor, 'group_restored', null, () =>
          this.sql.exec('UPDATE group_info SET deleted_at = NULL, last_seen_at = ?', now));
        await this.ctx.storage.setAlarm(now + TIMES.unused);
      }
      return Response.json(this.delta(since));
    }
    if (info.deleted_at !== null) {
      return fail(410, 'deleted', { name: info.name, until: info.deleted_at + TIMES.restore });
    }
    if (input.name !== info.name) {
      this.commit(info, input.actor, 'group_renamed', null, () => this.sql.exec('UPDATE group_info SET name = ?', input.name));
    }
    return Response.json(this.delta(since));
  }

  private putMember(info: Info, id: string, input: ReturnType<typeof parsePutMember>, since: number): Response {
    const members = this.members();
    const existing = members.find((m) => m.id === id);
    // Wer neu dazukommt, trägt sich selbst ein und ist deshalb noch unbekannt.
    if (input.actor !== id) this.checkActor(input.actor);

    if (existing) {
      const same = existing.name === input.name && existing.hidden === input.hidden;
      if (same) return Response.json(this.delta(since));
      if (existing.rev !== input.base) return fail(409, 'stale');
    } else {
      if (input.base !== 0) return fail(409, 'stale');
      if (members.length >= LIMITS.members) return fail(409, 'limit');
    }
    if (members.some((m) => m.id !== id && sameName(m.name, input.name))) return fail(409, 'name_taken');

    this.commit(info, input.actor, existing ? 'member_changed' : 'member_added', id, (rev) => {
      this.sql.exec(
        `INSERT INTO members VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, hidden = excluded.hidden, rev = excluded.rev`,
        id, input.name, existing?.position ?? members.length, input.hidden ? 1 : 0, rev);
    });
    return Response.json(this.delta(since));
  }

  private putEntry(info: Info, id: string, input: ReturnType<typeof parsePutEntry>, since: number): Response {
    const { actor, base, ...values } = input;
    this.checkActor(actor);
    const members = this.members();
    const position = new Map(members.map((m) => [m.id, m.position]));
    if (![values.payer, ...values.participants].every((p) => position.has(p))) throw new InvalidInput();
    // Feste Reihenfolge, denn sie entscheidet, wer Restcents trägt.
    values.participants.sort((a, b) => position.get(a)! - position.get(b)!);

    const existing = this.entry(id);
    const done = () => Response.json(this.delta(since));
    if (existing) {
      if (base === 0) return done(); // Wiederholung eines neuen Eintrags
      if (existing.type !== values.type) throw new InvalidInput();
      if (sameEntry(existing, values)) return done();
      if (existing.rev !== base) return fail(409, 'stale');
    } else {
      if (base !== 0) return fail(409, 'stale');
      if (values.deleted) throw new InvalidInput();
      const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM entries').one().n;
      if (count >= LIMITS.entries) return fail(409, 'limit');
    }

    let newPlan: boolean;
    if (values.type === 'payment') {
      // An einer Zahlung ändert sich nur, ob sie gilt.
      if (existing && !sameEntry(existing, { ...values, deleted: existing.deleted })) throw new InvalidInput();
      const current = values.planRev === info.plan_rev;
      if (!existing && !current) return fail(409, 'plan_changed');
      if (current && !values.deleted) {
        const row = plan(members, this.entries(), info.plan_rev)
          .find((r) => r.from === values.payer && r.to === values.participants[0] && r.cents === values.cents);
        if (!row) return fail(409, 'plan_changed');
        if (row.paidBy !== null) return done(); // Jemand war schneller.
      }
      // In einem alten Plan kann dieselbe Zeile inzwischen anders abgehakt sein. Beide zusammen wären eine zu viel.
      if (!values.deleted && this.hasOtherPayment(id, values)) return fail(409, 'already_paid');
      newPlan = !current;
    } else {
      // Nur die Notiz zu ändern, rechnet nichts neu. Die Haken bleiben stehen.
      newPlan = !existing || existing.deleted !== values.deleted || !sameMoney(existing, values);
    }

    const action = !existing ? 'entry_added'
      : existing.deleted === values.deleted ? 'entry_changed'
        : values.deleted ? 'entry_deleted' : 'entry_restored';
    this.commit(info, actor, action, id, (rev) => {
      this.sql.exec(
        `INSERT INTO entries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET payer_id = excluded.payer_id, participants = excluded.participants,
           amount_cents = excluded.amount_cents, note = excluded.note, at = excluded.at,
           deleted = excluded.deleted, rev = excluded.rev, original = excluded.original`,
        id, values.type, values.payer, JSON.stringify(values.participants), values.cents,
        values.note, values.at, values.planRev, values.deleted ? 1 : 0, rev,
        values.original ? JSON.stringify(values.original) : null);
      if (newPlan) this.sql.exec('UPDATE group_info SET plan_rev = ?', rev);
    });
    return done();
  }

  private hasOtherPayment(id: string, { planRev, payer, participants }: Values): boolean {
    return this.sql.exec(
      "SELECT 1 FROM entries WHERE type = 'payment' AND deleted = 0 AND plan_rev = ? AND payer_id = ? AND participants = ? AND id <> ?",
      planRev, payer, JSON.stringify(participants), id).toArray().length > 0;
  }

  private checkActor(actor: string | null) {
    if (actor !== null && this.sql.exec('SELECT 1 FROM members WHERE id = ?', actor).toArray().length === 0) throw new InvalidInput();
  }

  // ---------- Live ----------

  private openLive(request: Request, since: number): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return fail(400, 'invalid');
    // Jede Änderung geht an alle Verbindungen. Ohne Live-Verbindung fragt die App von selbst nach.
    if (this.ctx.getWebSockets().length >= LIMITS.sockets) return fail(429, 'rate_limited');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify(this.delta(since)));
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': PROTOCOL } });
  }

  private broadcast(message: string) {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message);
      } catch {
        // Verbindung ist gerade abgerissen. Das Gerät holt den Rückstand beim Neuverbinden.
      }
    }
  }

  private closeAll(reason: string) {
    for (const socket of this.ctx.getWebSockets()) socket.close(4000, reason);
  }

  /**
   * Geändert wird nur über HTTP, und das Lebenszeichen beantwortet die Laufzeit. Wer hier etwas anderes
   * schickt, fliegt raus: Sonst ließe sich an den Limits vorbei das Tageskontingent aufbrauchen.
   */
  override webSocketMessage(socket: WebSocket) {
    if (socket.readyState === WebSocket.OPEN) return socket.close(1008, 'unexpected');
    // Schließen ist nur eine Bitte. Wer trotzdem weitersendet, lässt sich nur so trennen.
    // Das trifft kurz auch die anderen Geräte der Gruppe, die verbinden sich von selbst neu.
    this.ctx.abort('Live-Verbindung missbraucht');
  }

  override webSocketClose(socket: WebSocket, code: number) {
    try {
      // 1005 und 1006 sind reine Meldecodes und dürfen nicht gesendet werden.
      socket.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      // Schon geschlossen.
    }
  }

  // ---------- Aufräumen ----------

  /** Merkt sich höchstens einmal am Tag, dass die Gruppe benutzt wird. */
  private seen(info: Info) {
    const now = Date.now();
    if (now - info.last_seen_at > TIMES.day) this.sql.exec('UPDATE group_info SET last_seen_at = ?', now);
  }

  override async alarm() {
    const info = this.info();
    if (!info) return;
    const due = info.deleted_at !== null ? info.deleted_at + TIMES.restore : info.last_seen_at + TIMES.unused;
    if (Date.now() < due) {
      await this.ctx.storage.setAlarm(due);
      return;
    }
    this.closeAll('gone');
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

function parseSince(value: string | null): number {
  if (value === null) return 0;
  if (!/^\d{1,15}$/.test(value)) throw new InvalidInput();
  return Number(value);
}

type Values = Omit<Entry, 'id' | 'rev'>;
const sameMoney = (a: Values, b: Values) =>
  a.payer === b.payer && a.cents === b.cents && a.participants.join() === b.participants.join();
const sameOriginal = ({ original: a }: Values, { original: b }: Values) =>
  a?.currency === b?.currency && a?.amount === b?.amount && a?.rate === b?.rate;
const sameEntry = (a: Values, b: Values) =>
  sameMoney(a, b) && sameOriginal(a, b) && a.note === b.note && a.at === b.at && a.planRev === b.planRev && a.deleted === b.deleted;
