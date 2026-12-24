import { FOREIGN_CODES, type Rates } from '../shared/currency';

const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

/** Die Referenzkurse der EZB. Neue gibt es an Werktagen gegen 16 Uhr, sonst gilt der letzte. */
export async function fetchRates(): Promise<Rates> {
  // Cloudflare hebt die Antwort eine Stunde auf, damit nicht jedes Gerät bei der EZB anfragt.
  const response = await fetch(ECB, { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`EZB antwortet mit ${response.status}`);
  const xml = await response.text();
  const rates: Rates = {};
  for (const code of FOREIGN_CODES) {
    const rate = Number(new RegExp(`currency=['"]${code}['"]\\s+rate=['"]([\\d.]+)['"]`).exec(xml)?.[1]);
    if (rate > 0) rates[code] = rate;
  }
  if (Object.keys(rates).length === 0) throw new Error('EZB-Antwort ohne Kurse');
  return rates;
}
