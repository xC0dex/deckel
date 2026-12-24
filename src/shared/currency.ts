export const FOREIGN_CODES = ['DKK', 'SEK'] as const;

export type Foreign = (typeof FOREIGN_CODES)[number];
export type Currency = 'EUR' | Foreign;

export const isForeign = (value: unknown): value is Foreign => FOREIGN_CODES.includes(value as Foreign);

export const currencyOf = (value: unknown): Currency => (isForeign(value) ? value : 'EUR');

export type Rates = Partial<Record<Foreign, number>>;

export interface Original {
  currency: Foreign;
  amount: number;
  rate: number;
}

export const toEuroCents = ({ amount, rate }: Pick<Original, 'amount' | 'rate'>) => Math.round(amount / rate);
