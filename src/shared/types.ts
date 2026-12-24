import type { Original } from './currency';

export interface Member {
  id: string;
  name: string;
  position: number;
  hidden: boolean;
  rev: number;
}

export interface Entry {
  id: string;
  type: 'expense' | 'payment';
  payer: string;
  participants: string[];
  cents: number;
  original?: Original | null;
  note: string;
  at: number;
  planRev: number | null;
  deleted: boolean;
  rev: number;
}

export interface GroupInfo {
  name: string;
  planRev: number;
  createdAt: number;
}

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
