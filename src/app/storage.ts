/** Was dieses Gerät sich merkt. Der Server hat die Wahrheit, hier liegt nur eine Kopie. */
import type { Currency, Rates } from '../shared/currency';
import type { Delta, ErrorCode, PutEntry } from '../shared/types';

export interface SavedGroup {
  key: string;
  name: string;
  /** Wer ich in dieser Gruppe bin. */
  me: string | null;
  /** Womit ich hier zuletzt bezahlt habe. Im Urlaub wählt man sie so nur einmal. */
  currency?: Currency;
}

export type Snapshot = Omit<Delta, 'since'>;

/** Eine Ausgabe, die der Server noch nicht bestätigt hat. */
export interface Pending {
  id: string;
  value: PutEntry;
  /** Mindestens ein Versuch lief. Der Server könnte sie also schon kennen. */
  sent?: true;
  /** Zurückgenommen, während sie schon unterwegs war. Wird zu Ende gesendet und dann gelöscht. */
  undone?: true;
  failed?: ErrorCode;
}

export type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const GROUPS = 'deckel.groups';
const RATES = 'deckel.rates';
const snapshotKey = (key: string) => `deckel.snapshot.${key}`;
const pendingKey = (key: string) => `deckel.pending.${key}`;

export function createStorage(store: () => KeyValue) {
  function read<T>(name: string, fallback: T): T {
    try {
      const raw = store().getItem(name);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  }
  /** false, wenn der Browser nicht speichert (voll oder verboten). */
  function write(name: string, value: unknown): boolean {
    try {
      store().setItem(name, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  const groups = () => read<SavedGroup[]>(GROUPS, []);
  return {
    groups,
    group: (key: string) => groups().find((g) => g.key === key) ?? null,
    /** Wie ich in der zuletzt gespeicherten Gruppe heiße. Spart das Tippen in der nächsten. */
    ownName(): string {
      for (const { key, me } of groups()) {
        const name = me && read<Snapshot | null>(snapshotKey(key), null)?.members.find((m) => m.id === me)?.name;
        if (name) return name;
      }
      return '';
    },
    /** Zuletzt benutzte Gruppe steht oben. */
    saveGroup: (group: SavedGroup) => write(GROUPS, [group, ...groups().filter((g) => g.key !== group.key)]),
    forget(key: string) {
      write(GROUPS, groups().filter((g) => g.key !== key));
      try {
        store().removeItem(snapshotKey(key));
        store().removeItem(pendingKey(key));
      } catch { /* Ohne Speicher gibt es nichts zu löschen. */ }
    },
    rates: () => read<{ day: string; rates: Rates } | null>(RATES, null),
    saveRates: (value: { day: string; rates: Rates }) => write(RATES, value),
    snapshot: (key: string) => read<Snapshot | null>(snapshotKey(key), null),
    saveSnapshot: (key: string, value: Snapshot) => write(snapshotKey(key), value),
    pending: (key: string) => read<Pending[]>(pendingKey(key), []),
    /** Liest immer frisch, damit zwei offene Fenster sich nichts überschreiben. */
    changePending: (key: string, edit: (list: Pending[]) => Pending[]) =>
      write(pendingKey(key), edit(read<Pending[]>(pendingKey(key), []))),
  };
}

/** Die angefangene neue Ausgabe. Gilt nur für dieses Fenster und übersteht das Neuladen. */
const draftKey = (key: string) => `deckel.draft.${key}`;
export const drafts = {
  read(key: string): string | null {
    try { return sessionStorage.getItem(draftKey(key)); } catch { return null; }
  },
  save(key: string, value: string) {
    try { sessionStorage.setItem(draftKey(key), value); } catch { /* Dann übersteht sie das Neuladen eben nicht. */ }
  },
  clear(key: string) {
    try { sessionStorage.removeItem(draftKey(key)); } catch { /* Ohne Speicher gibt es nichts zu löschen. */ }
  },
};

export type AppStorage = ReturnType<typeof createStorage>;
export const storage = createStorage(() => localStorage);
