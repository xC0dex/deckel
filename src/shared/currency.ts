/**
 * Fremde Währungen. Eine weitere ist eine Zeile hier, sofern die EZB sie führt und sie zwei Nachkommastellen hat.
 * Abgerechnet wird immer in Euro.
 */
export const FOREIGN = {
  DKK: 'Dänische Kronen',
  SEK: 'Schwedische Kronen',
} as const;

export type Foreign = keyof typeof FOREIGN;
export type Currency = 'EUR' | Foreign;

export const FOREIGN_CODES = Object.keys(FOREIGN) as Foreign[];
export const isForeign = (value: unknown): value is Foreign => FOREIGN_CODES.includes(value as Foreign);

/** Für Gespeichertes und Eingaben: Was unbekannt ist, gilt als Euro. */
export const currencyOf = (value: unknown): Currency => (isForeign(value) ? value : 'EUR');
export const nameOf = (currency: Currency) => (currency === 'EUR' ? 'Euro' : FOREIGN[currency]);

/** Wie viel ein Euro wert ist, z. B. 7,4756 bei DKK. */
export type Rates = Partial<Record<Foreign, number>>;

/** Was wirklich bezahlt wurde. Der Kurs bleibt am Eintrag, damit sich alte Beträge nie ändern. */
export interface Original {
  currency: Foreign;
  /** In Hundertsteln, wie Cent. */
  amount: number;
  rate: number;
}

/** App und Server rechnen damit gleich, der Server prüft das Ergebnis der App nach. */
export const toEuroCents = ({ amount, rate }: Pick<Original, 'amount' | 'rate'>) => Math.round(amount / rate);
