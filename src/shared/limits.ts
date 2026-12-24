export const LIMITS = {
  members: 50,
  entries: 5000,
  cents: 99_999_999,
  note: 80,
  groupName: 60,
  memberName: 30,
  bodyBytes: 16 * 1024,
  history: 500,
  /** Gleichzeitige Live-Verbindungen je Gruppe. Reicht für vier Geräte je Person. */
  sockets: 200,
} as const;

const DAY = 24 * 60 * 60 * 1000;
export const TIMES = {
  day: DAY,
  /** So lange lässt sich eine gelöschte Gruppe wiederherstellen. */
  restore: 30 * DAY,
  /** So lange bleibt eine ungenutzte Gruppe bestehen. */
  unused: 365 * DAY,
} as const;

export const PROTOCOL = 'deckel.v1';
export const API = '/api/v1';
