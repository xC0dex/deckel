import { FOREIGN_CODES, type Rates } from '../shared/currency';
import { request } from './api';
import { storage } from './storage';

const CODES = FOREIGN_CODES.join();

export async function loadRates(key: string): Promise<Rates> {
  const day = new Date().toDateString();
  const saved = storage.rates();
  if (saved?.day === day && saved.codes === CODES) return saved.rates;
  const result = await request<Rates>(key, 'GET', '/rates');
  if (!result.ok) return saved?.rates ?? {};
  storage.saveRates({ day, codes: CODES, rates: result.data });
  return result.data;
}
