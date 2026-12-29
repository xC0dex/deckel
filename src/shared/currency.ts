import { LIMITS } from './limits';

export const FOREIGN_CODES = [
  'AUD', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'GBP', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY',
  'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN', 'RON', 'SEK', 'SGD', 'THB', 'TRY', 'USD', 'ZAR',
] as const;

export type Foreign = (typeof FOREIGN_CODES)[number];
export type Currency = 'EUR' | Foreign;

const WHOLE: readonly Currency[] = ['HUF', 'IDR', 'ISK', 'JPY', 'KRW'];
export const isWhole = (currency: Currency) => WHOLE.includes(currency);
export const maxAmount = (currency: Currency) => (isWhole(currency) ? LIMITS.wholeAmount : LIMITS.cents);

export const isForeign = (value: unknown): value is Foreign => FOREIGN_CODES.includes(value as Foreign);

export const currencyOf = (value: unknown): Currency => (isForeign(value) ? value : 'EUR');

export type Rates = Partial<Record<Foreign, number>>;

export interface Original {
  currency: Foreign;
  amount: number;
  rate: number;
  fee?: number;
}

export function toEuroCents({ amount, rate, fee = 0 }: Omit<Original, 'currency'>): number {
  const cents = Math.round(amount / rate);
  return cents + Math.round((cents * fee) / 10_000);
}
