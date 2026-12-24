/** Datenformen, die App und Server teilen. Beträge sind immer ganze Cent. */
import type { Original } from './currency';

export interface Member {
  id: string;
  name: string;
  /** Reihenfolge in der Gruppe. Ändert sich nie, denn die Rechnung hängt davon ab. */
  position: number;
  hidden: boolean;
  rev: number;
}

export interface Entry {
  id: string;
  type: 'expense' | 'payment';
  payer: string;
  /** Für wen. Bei einer Zahlung genau eine Person: der Empfänger. */
  participants: string[];
  /** Immer Euro. Damit rechnet alles. */
  cents: number;
  /** Nur bei Ausgaben in fremder Währung. Fehlt auf Geräten, die den Eintrag noch aus der Zeit davor kennen. */
  original?: Original | null;
  note: string;
  /** Zeitpunkt laut Gerät, damit offline Eingetragenes das richtige Datum hat. */
  at: number;
  /** Nur bei Zahlungen: der Plan, zu dem der Haken gehört. */
  planRev: number | null;
  deleted: boolean;
  rev: number;
}

export interface GroupInfo {
  name: string;
  planRev: number;
  createdAt: number;
}

/** Alle Änderungen nach `since` bis einschließlich `rev`. Bei since 0 der ganze Stand. */
export interface Delta {
  since: number;
  rev: number;
  group: GroupInfo;
  members: Member[];
  entries: Entry[];
}

export type Action =
  | 'group_created' | 'group_renamed' | 'group_deleted' | 'group_restored'
  | 'member_added' | 'member_changed'
  | 'entry_added' | 'entry_changed' | 'entry_deleted' | 'entry_restored';

export interface HistoryItem {
  rev: number;
  at: number;
  actor: string | null;
  action: Action;
  target: string | null;
}

export type ErrorCode =
  | 'invalid' | 'unauthorized' | 'not_found' | 'stale' | 'plan_changed' | 'already_paid' | 'name_taken'
  | 'limit' | 'deleted' | 'too_large' | 'rate_limited' | 'internal';

export interface ApiError {
  error: ErrorCode;
  /** Bei "deleted": Name und Ende der Frist, damit die App Wiederherstellen anbieten kann. */
  name?: string;
  until?: number;
}

export interface CreateGroup {
  name: string;
  members: { id: string; name: string }[];
}

export interface PatchGroup {
  actor: string | null;
  name?: string;
  deleted?: boolean;
}

export interface PutMember {
  actor: string | null;
  base: number;
  name: string;
  hidden: boolean;
}

export interface PutEntry extends Omit<Entry, 'id' | 'rev'> {
  actor: string | null;
  base: number;
}
