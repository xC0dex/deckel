/** Abgleich einer Gruppe: letzter Stand, Live-Verbindung und Warteschlange. Ohne DOM, damit testbar. */
import { balances } from '../core/settle';
import { newId } from '../shared/key';
import { API, PROTOCOL } from '../shared/limits';
import type { Delta, Entry, PutEntry } from '../shared/types';
import { cleanText } from '../shared/validate';
import { isTemporary, request, type Failure, type Result } from './api';
import type { AppStorage, Pending, Snapshot } from './storage';

export type NewExpense = Pick<Entry, 'payer' | 'participants' | 'cents' | 'original' | 'note'>;
type Problem = Pick<Failure, 'error' | 'name' | 'until'>;

/** Alle Fristen in Millisekunden. Tests stellen sie kürzer. */
export const TIMING = {
  pingEvery: 30_000,
  pongWithin: 10_000,
  /** So lange darf es bis zur ersten Nachricht dauern. */
  openWithin: 10_000,
  firstRetry: 1000,
  lastRetry: 30_000,
  /** Pause, wenn der Server "zu viele Anfragen" meldet. Jeder Versuch davor würde sie verlängern. */
  rateLimited: 65_000,
  /** Abstand der Versuche für Gruppen, die gerade nicht offen sind. */
  othersEvery: 30_000,
};

export class Session {
  snapshot: Snapshot | null;
  /** true, solange die Live-Verbindung steht. */
  live = false;
  /** Gesetzt, wenn die Gruppe nicht (mehr) erreichbar ist: unbekannt oder gelöscht. */
  problem: Problem | null = null;
  /** true, sobald ein Verbindungsversuch gescheitert ist. */
  offline = false;

  private listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private failures = 0;
  private running = false;
  private flushing = false;
  private flushFailures = 0;
  private flushTimer?: ReturnType<typeof setTimeout>;
  private holdUntil = 0;
  /** Gilt vor dem gespeicherten Stand. So wirkt eine Änderung auch, wenn der Speicher voll ist. */
  private marks = new Map<string, Partial<Pending> & { gone?: true }>();
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private openTimer?: ReturnType<typeof setTimeout>;
  private pongTimer?: ReturnType<typeof setTimeout>;

  constructor(
    readonly key: string,
    private storage: AppStorage,
    private origin: string,
  ) {
    this.snapshot = storage.snapshot(key);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private changed() {
    for (const listener of this.listeners) listener();
  }

  /** Alles, was noch zum Server muss, auch Zurückgenommenes. */
  get pending(): Pending[] {
    return this.storage.pending(this.key)
      .filter((p) => !this.marks.get(p.id)?.gone)
      .map((p) => ({ ...p, ...this.marks.get(p.id) }));
  }
  /** Was als "noch nicht gesendet" zu zeigen ist. Bestätigtes steht schon bei den Einträgen. */
  get waiting(): Pending[] {
    const known = new Set(this.snapshot?.entries.map((e) => e.id));
    return this.pending.filter((p) => !p.undone && !known.has(p.id));
  }
  /** true, wenn Wartendes gerade nicht durchkommt. Kurzes Senden im Normalfall soll niemand sehen. */
  get stuck(): boolean {
    return this.offline || this.flushFailures > 0 || Date.now() < this.holdUntil;
  }
  /** Bestätigte Einträge, ohne die, deren Rücknahme noch läuft. */
  get entries(): Entry[] {
    const undone = new Set(this.pending.filter((p) => p.undone).map((p) => p.id));
    return (this.snapshot?.entries ?? []).filter((e) => !undone.has(e.id));
  }
  private mark(id: string, change: Partial<Pending>) {
    this.marks.set(id, { ...this.marks.get(id), ...change });
    this.storage.changePending(this.key, (list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }
  get rev(): number {
    return this.snapshot?.rev ?? 0;
  }

  start() {
    this.running = true;
    this.connect();
  }
  stop() {
    this.running = false;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.flushTimer);
    this.disconnect();
  }

  /** Beim Zurückkehren in die App: Verbindung prüfen, statt auf das nächste Lebenszeichen zu warten. */
  wake() {
    if (!this.running) return;
    this.failures = 0;
    if (this.socket?.readyState === WebSocket.OPEN) this.ping();
    else if (this.socket?.readyState !== WebSocket.CONNECTING) this.connect();
  }

  // ---------- Stand ----------

  /**
   * Übernimmt Änderungen. `asked` ist der Stand, mit dem gefragt wurde, bei Live-Nachrichten null.
   * Fehlt etwas dazwischen, wird nichts übernommen, sondern der Rückstand geholt.
   */
  apply(delta: Delta, asked: number | null) {
    const current = this.snapshot;
    // Der Server kennt unseren Stand nicht mehr und hat alles neu geschickt.
    const reset = asked !== null && asked > 0 && delta.since === 0;
    if (!current || reset) {
      if (delta.since !== 0) return void this.refresh();
      this.snapshot = { rev: delta.rev, group: delta.group, members: delta.members, entries: delta.entries };
    } else {
      if (delta.since > current.rev) return void this.refresh();
      if (delta.rev <= current.rev) return;
      this.snapshot = {
        rev: delta.rev,
        group: delta.group,
        members: merge(current.members, delta.members).sort((a, b) => a.position - b.position),
        entries: merge(current.entries, delta.entries),
      };
    }
    this.problem = null;
    this.storage.saveSnapshot(this.key, this.snapshot);
    this.changed();
  }

  async refresh(): Promise<Result> {
    const asked = this.rev;
    return this.settle(await request(this.key, 'GET', `/group?since=${asked}`), asked);
  }

  /** Jede Änderung geht hier durch. Die Antwort enthält immer den ganzen Rückstand. */
  async send(method: 'PUT' | 'PATCH', path: string, body: unknown): Promise<Result> {
    const asked = this.rev;
    const result = this.settle(await request(this.key, method, `${path}?since=${asked}`, body), asked);
    // Bei einem Widerspruch gleich den neuen Stand holen, damit die Meldung dazu passt.
    if (!result.ok && (result.error === 'stale' || result.error === 'plan_changed' || result.error === 'name_taken')) await this.refresh();
    return result;
  }

  private settle(result: Result, asked: number): Result {
    if (result.ok) {
      this.offline = false;
      if (result.data) this.apply(result.data, asked);
    } else if (result.error === 'not_found' || result.error === 'deleted') {
      this.problem = result;
      this.disconnect();
      this.changed();
    } else if (result.error === 'offline' && !this.offline) {
      this.offline = true;
      this.changed();
    }
    return result;
  }

  // ---------- Einträge ----------

  /** Neue Ausgaben landen immer zuerst auf dem Gerät. So geht auch ohne Netz nichts verloren. */
  add(actor: string | null, expense: NewExpense): string | null {
    const id = newId();
    // Genau so speichert der Server die Notiz. Sonst erkennt finish() die eigene Ausgabe nicht wieder.
    const value: PutEntry = { ...expense, note: cleanText(expense.note), actor, base: 0, type: 'expense', at: Date.now(), planRev: null, deleted: false };
    if (!this.storage.changePending(this.key, (list) => [...list, { id, value }])) return null;
    this.changed();
    void this.flush();
    return id;
  }

  private drop(id: string) {
    this.marks.set(id, { gone: true });
    this.storage.changePending(this.key, (list) => list.filter((p) => p.id !== id));
  }

  discard(id: string) {
    this.drop(id);
    this.changed();
  }

  retry(id: string) {
    this.mark(id, { failed: undefined });
    this.changed();
    void this.flush();
  }

  /**
   * Nimmt eine gerade eingetragene Ausgabe zurück. Ist sie schon unterwegs, weiß niemand, ob der
   * Server sie hat. Dann wird sie zu Ende gesendet und danach gelöscht, notfalls auch viel später.
   */
  async undoAdd(actor: string | null, id: string): Promise<Result | null> {
    const waiting = this.pending.find((p) => p.id === id);
    if (waiting) {
      if (waiting.sent && !waiting.failed) this.mark(id, { undone: true });
      else this.drop(id);
      this.changed();
      void this.flush();
      return null;
    }
    const own = this.confirmed.get(id);
    return own ? this.put(actor, own, { deleted: true }) : null;
  }
  /** Eigene neue Ausgaben, so wie der Server sie bestätigt hat. */
  private confirmed = new Map<string, Entry>();

  /** base ist der Stand, den die Person beim Ändern gesehen hat. */
  put(actor: string | null, entry: Entry, change: Partial<Entry>): Promise<Result> {
    const { id, rev, ...values } = entry;
    return this.send('PUT', `/entries/${id}`, { ...values, ...change, actor, base: rev });
  }

  /** Sendet alles Wartende der Reihe nach. */
  async flush() {
    if (this.flushing || Date.now() < this.holdUntil) return;
    this.flushing = true;
    clearTimeout(this.flushTimer);
    try {
      // Zurückgenommen und abgelehnt: Niemand sieht es mehr, aber es würde das Abhaken sperren.
      for (const p of this.pending) if (p.failed && p.undone) this.discard(p.id);
      for (;;) {
        const next = this.pending.find((p) => !p.failed);
        if (!next || this.problem) return;
        this.mark(next.id, { sent: true });
        const result = await this.send('PUT', `/entries/${next.id}`, next.value);
        const error = result.ok ? await this.finish(next, result.data) : result.error;
        if (error === null) this.flushFailures = 0;
        else if (isTemporary(error)) return this.flushLater(error);
        else if (this.problem) return;
        // Zurückgenommen und abgelehnt: Dann gibt es nichts mehr zu tun.
        else if (this.pending.find((p) => p.id === next.id)?.undone) this.discard(next.id);
        else {
          this.mark(next.id, { failed: error as Exclude<Failure['error'], 'offline'> });
          this.changed();
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  /** Der Server hat die Ausgabe. Wurde sie inzwischen zurückgenommen, wird sie dort gelöscht. */
  private async finish({ id, value }: Pending, delta: Delta): Promise<Failure['error'] | null> {
    const row = delta.entries.find((e) => e.id === id) ?? this.snapshot?.entries.find((e) => e.id === id);
    // Kam die Antwort erst im zweiten Anlauf, kann inzwischen jemand anderes sie geändert haben.
    const mine = row && !row.deleted && row.cents === value.cents && row.payer === value.payer && row.note === value.note;
    if (mine) this.confirmed.set(id, row);
    if (mine && this.pending.find((p) => p.id === id)?.undone) {
      const result = await this.put(value.actor, row, { deleted: true });
      if (!result.ok && result.error !== 'stale') return result.error;
    }
    this.discard(id);
    return null;
  }

  private flushLater(error: Failure['error']) {
    this.flushFailures++;
    const wait = error === 'rate_limited' ? TIMING.rateLimited : backoff(this.flushFailures - 1);
    // Ohne Netz darf jeder neue Anlass sofort einen Versuch auslösen. Einen überlasteten Server nicht.
    this.holdUntil = error === 'offline' ? 0 : Date.now() + wait;
    this.changed();
    clearTimeout(this.flushTimer);
    if (this.running) this.flushTimer = setTimeout(() => { this.holdUntil = 0; void this.flush(); }, wait);
  }

  // ---------- Live ----------

  private connect() {
    clearTimeout(this.reconnectTimer);
    this.disconnect();
    if (!this.running) return;
    const asked = this.rev;
    // Der Schlüssel steht im Protokollfeld, weil Browser hier keine eigenen Header erlauben.
    const socket = new WebSocket(`${this.origin.replace(/^http/, 'ws')}${API}/live?since=${asked}`, [PROTOCOL, this.key]);
    this.socket = socket;
    let first = true;

    socket.onmessage = (event) => {
      if (socket !== this.socket) return;
      clearTimeout(this.pongTimer);
      this.pongTimer = undefined;
      if (event.data === 'pong') return;
      if (first) {
        clearTimeout(this.openTimer);
        this.failures = 0;
        this.live = true;
        this.offline = false;
      }
      this.apply(JSON.parse(event.data as string) as Delta, first ? asked : null);
      if (first) {
        first = false;
        this.changed();
        void this.flush();
      }
    };
    const lost = () => {
      if (socket !== this.socket) return;
      this.disconnect();
      this.changed();
      void this.reconnect(first);
    };
    socket.onclose = lost;
    this.openTimer = setTimeout(lost, TIMING.openWithin);
    this.pingTimer = setInterval(() => this.ping(), TIMING.pingEvery);
  }

  private async reconnect(neverOpened: boolean) {
    // Browser verraten nicht, warum eine Verbindung scheitert. Eine normale Anfrage schon.
    // Kommt sie durch, geht auch Wartendes durch, selbst wenn nur die Live-Verbindung blockiert ist.
    if ((neverOpened || this.failures === 0) && (await this.refresh()).ok) void this.flush();
    if (!this.running || this.problem || this.socket) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), backoff(this.failures++));
  }

  private ping() {
    if (this.socket?.readyState !== WebSocket.OPEN || this.pongTimer !== undefined) return;
    this.socket.send('ping');
    this.pongTimer = setTimeout(() => {
      // Keine Antwort: Die Verbindung ist tot, auch wenn der Browser es noch nicht weiß.
      this.disconnect();
      this.changed();
      if (this.running) this.connect();
    }, TIMING.pongWithin);
  }

  private disconnect() {
    clearInterval(this.pingTimer);
    clearTimeout(this.openTimer);
    clearTimeout(this.pongTimer);
    this.pongTimer = undefined;
    const socket = this.socket;
    this.socket = null;
    this.live = false;
    socket?.close();
  }
}

/** Wachsende Wartezeit plus Zufall, damit nach einer Störung nicht alle Geräte gleichzeitig kommen. */
const backoff = (failures: number) =>
  Math.min(TIMING.lastRetry, TIMING.firstRetry * 2 ** Math.min(failures, 10)) * (0.5 + Math.random() / 2);

/** Mein Saldo samt Wartendem. null, solange nicht bekannt ist, wer ich bin. */
export function standOf(snapshot: Snapshot | null, entries: Entry[], waiting: Pending[], me: string | null): number | null {
  if (!snapshot || !snapshot.members.some((m) => m.id === me)) return null;
  const known = new Set(snapshot.members.map((m) => m.id));
  const counted = waiting.filter((p) => !p.failed && [p.value.payer, ...p.value.participants].every((id) => known.has(id)));
  return balances(snapshot.members, [...entries, ...counted.map((p) => p.value)]).get(me!)!;
}

/**
 * Sendet, was in anderen Gruppen noch wartet, und versucht es weiter, bis alles durch ist.
 * Sonst bliebe es liegen, bis jemand genau diese Gruppe öffnet.
 */
export function flushOthers(storage: AppStorage, origin: string, openKey: string | null) {
  // Bleiben erhalten, damit eine Pause nach "zu viele Anfragen" auch für den nächsten Versuch gilt.
  const sessions = new Map<string, Session>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const waits = (key: string) => storage.pending(key).some((p) => !p.failed);

  async function send(): Promise<void> {
    let left = false;
    for (const { key } of storage.groups()) {
      if (key === openKey || !waits(key)) continue;
      const session = sessions.get(key) ?? new Session(key, storage, origin);
      sessions.set(key, session);
      await session.flush();
      if (stopped) return;
      if (!session.problem && waits(key)) left = true;
    }
    clearTimeout(timer);
    if (left && !stopped) timer = setTimeout(() => void send(), TIMING.othersEvery);
  }
  return { send, stop() { stopped = true; clearTimeout(timer); } };
}

function merge<T extends { id: string; rev: number }>(current: T[], changes: T[]): T[] {
  const byId = new Map(current.map((row) => [row.id, row]));
  for (const row of changes) {
    const known = byId.get(row.id);
    if (!known || row.rev > known.rev) byId.set(row.id, row);
  }
  return [...byId.values()];
}
