import type { ApiError, ErrorCode } from '../shared/types';

export const fail = (status: number, error: ErrorCode, extra: Omit<ApiError, 'error'> = {}) =>
  Response.json({ error, ...extra } satisfies ApiError, { status });
