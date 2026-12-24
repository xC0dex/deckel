/** Schlüssel und IDs. Nur Buchstaben und Ziffern, damit Messenger Links nicht abschneiden. */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const KEY_LENGTH = 22; // rund 131 Bit
const ID_LENGTH = 16;

function random(length: number): string {
  let result = '';
  while (result.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      // 248 = 4 * 62. Größere Werte verwerfen, sonst kämen manche Zeichen häufiger vor.
      if (byte < 248 && result.length < length) result += ALPHABET[byte % 62];
    }
  }
  return result;
}

export const newKey = () => random(KEY_LENGTH);
export const newId = () => random(ID_LENGTH);

export const isKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9]{22}$/.test(value);
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9]{16}$/.test(value);

export const linkFor = (origin: string, key: string) => `${origin}/g#${key}`;

/** Findet den Schlüssel in einem Link, auch wenn Text drumherum steht. */
export function keyFrom(text: string): string | null {
  const value = text.trim();
  if (isKey(value)) return value;
  return /\/g\/?#([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(value)?.[1] ?? null;
}
