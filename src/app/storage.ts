import type { Currency, Rates } from '../shared/currency';
import type { Delta, Entry, ErrorCode, PutEntry } from '../shared/types';
import type { Language } from './i18n';

export interface SavedGroup {
  key: string;
  name: string;
  me: string | null;
  currency?: Currency;
}

export type Snapshot = Omit<Delta, 'since'>;

export interface Pending {
  id: string;
  value: PutEntry;
  sent?: true;
  undone?: true;
  failed?: ErrorCode;
}

export interface SavedRates {
  day: string;
  codes?: string;
  rates: Rates;
}

export type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const GROUPS = 'deckel.groups';
const RATES = 'deckel.rates';
const LANGUAGE = 'deckel.language';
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
    ownName(): string {
      for (const { key, me } of groups()) {
        const name = me && read<Snapshot | null>(snapshotKey(key), null)?.members.find((m) => m.id === me)?.name;
        if (name) return name;
      }
      return '';
    },
    paidBy: (payer: string): Entry[] =>
      groups().flatMap(({ key, me }) => read<Snapshot | null>(snapshotKey(key), null)?.entries.filter((e) => e.payer === me).map((e) => ({ ...e, payer })) ?? []),
    saveGroup: (group: SavedGroup) => write(GROUPS, [group, ...groups().filter((g) => g.key !== group.key)]),
    forget(key: string) {
      write(GROUPS, groups().filter((g) => g.key !== key));
      try {
        store().removeItem(snapshotKey(key));
        store().removeItem(pendingKey(key));
      } catch {}
    },
    rates: () => read<SavedRates | null>(RATES, null),
    saveRates: (value: SavedRates) => write(RATES, value),
    language: () => read<unknown>(LANGUAGE, null),
    saveLanguage: (value: Language) => write(LANGUAGE, value),
    snapshot: (key: string) => read<Snapshot | null>(snapshotKey(key), null),
    saveSnapshot: (key: string, value: Snapshot) => write(snapshotKey(key), value),
    pending: (key: string) => read<Pending[]>(pendingKey(key), []),
    changePending: (key: string, edit: (list: Pending[]) => Pending[]) =>
      write(pendingKey(key), edit(read<Pending[]>(pendingKey(key), []))),
  };
}

const draftKey = (key: string) => `deckel.draft.${key}`;
export const drafts = {
  read(key: string): string | null {
    try { return sessionStorage.getItem(draftKey(key)); } catch { return null; }
  },
  save(key: string, value: string) {
    try { sessionStorage.setItem(draftKey(key), value); } catch {}
  },
  clear(key: string) {
    try { sessionStorage.removeItem(draftKey(key)); } catch {}
  },
};

export type AppStorage = ReturnType<typeof createStorage>;
export const storage = createStorage(() => localStorage);
