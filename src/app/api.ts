import { API } from '../shared/limits';
import type { ApiError, CreateGroup, Delta, ErrorCode } from '../shared/types';
import { t } from './i18n';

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

export const isTemporary = (error: Failure['error']) => error === 'offline' || error === 'rate_limited' || error === 'internal';

export const explain = (error: Failure['error']): string => t.errors[error];
