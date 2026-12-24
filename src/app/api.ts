import { API } from '../shared/limits';
import type { ApiError, CreateGroup, Delta, ErrorCode } from '../shared/types';

/** "offline" heißt: keine Antwort bekommen. Alles andere hat der Server gesagt. */
export type Failure = { ok: false; error: ErrorCode | 'offline'; name?: string; until?: number };
export type Result<T = Delta> = { ok: true; data: T } | Failure;

export async function request<T = Delta>(key: string, method: string, path: string, body?: unknown): Promise<Result<T>> {
  try {
    const response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${key}` },
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data: unknown = response.status === 204 ? null : await response.json();
    return response.ok ? { ok: true, data: data as T } : { ok: false, ...(data as ApiError) };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export const createGroup = (key: string, value: CreateGroup) => request(key, 'POST', '/group', value);

/** Fehler, nach denen ein späterer Versuch Erfolg haben kann. */
export const isTemporary = (error: Failure['error']) => error === 'offline' || error === 'rate_limited' || error === 'internal';

export function explain(error: Failure['error']): string {
  switch (error) {
    case 'offline': return 'Keine Verbindung. Dafür brauchst du Internet.';
    case 'rate_limited': return 'Das waren zu viele Anfragen. Warte eine Minute.';
    case 'stale': return 'Das hat gerade jemand anderes geändert. Du siehst jetzt den neuen Stand.';
    case 'plan_changed': return 'Die Abrechnung hat sich gerade geändert. Schau noch einmal drauf.';
    case 'already_paid': return 'Diese Überweisung ist schon abgehakt.';
    case 'name_taken': return 'Diesen Namen gibt es schon.';
    case 'limit': return 'Die Gruppe ist voll. Mehr geht hier nicht hinein.';
    case 'deleted': return 'Diese Gruppe wurde gelöscht.';
    case 'not_found': return 'Diese Gruppe gibt es nicht.';
    case 'invalid': case 'too_large': case 'unauthorized': return 'Der Server hat die Eingabe abgelehnt.';
    case 'internal': return 'Auf dem Server ist etwas schiefgegangen. Versuche es noch einmal.';
  }
}
