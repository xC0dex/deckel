import { FOREIGN_CODES, type Rates } from '../shared/currency';

const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

export async function fetchRates(): Promise<Rates> {
  const response = await fetch(ECB, { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`ECB responded with ${response.status}`);
  const xml = await response.text();
  const rates: Rates = {};
  for (const code of FOREIGN_CODES) {
    const rate = Number(new RegExp(`currency=['"]${code}['"]\\s+rate=['"]([\\d.]+)['"]`).exec(xml)?.[1]);
    if (rate > 0) rates[code] = rate;
  }
  if (Object.keys(rates).length === 0) throw new Error('ECB response without rates');
  return rates;
}
