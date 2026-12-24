import type { Rates } from '../shared/currency';
import { request } from './api';
import { storage } from './storage';

/**
 * Holt die Kurse höchstens einmal am Tag, und erst wenn jemand etwas eintragen will.
 * Ohne Netz gelten die zuletzt geholten weiter.
 */
export async function loadRates(key: string): Promise<Rates> {
  const day = new Date().toDateString();
  const saved = storage.rates();
  if (saved?.day === day) return saved.rates;
  const result = await request<Rates>(key, 'GET', '/rates');
  if (!result.ok) return saved?.rates ?? {};
  storage.saveRates({ day, rates: result.data });
  return result.data;
}
