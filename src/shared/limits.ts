export const LIMITS = {
  members: 50,
  entries: 5000,
  cents: 99_999_999,
  wholeAmount: 99_999_999_900,
  fee: 99_99,
  note: 80,
  groupName: 60,
  memberName: 30,
  bodyBytes: 16 * 1024,
  history: 500,
  sockets: 200,
} as const;

const DAY = 24 * 60 * 60 * 1000;
export const TIMES = {
  day: DAY,
  restore: 30 * DAY,
  unused: 365 * DAY,
} as const;

export const PROTOCOL = 'deckel.v1';
export const API = '/api/v1';
