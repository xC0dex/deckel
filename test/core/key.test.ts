import { expect, test } from 'vitest';
import { isId, isKey, keyFrom, linkFor, newId, newKey } from '../../src/shared/key';

test('Schlüssel und IDs haben das erwartete Format und wiederholen sich nicht', () => {
  const keys = Array.from({ length: 500 }, newKey);
  expect(keys.every(isKey)).toBe(true);
  expect(new Set(keys).size).toBe(500);
  expect(isId(newId())).toBe(true);
});

test('Link einfügen: Schlüssel finden, auch mit Text drumherum', () => {
  const key = newKey();
  const link = linkFor('https://example.org', key);
  for (const text of [key, link, ` ${link} `, `Silvester: ${link}\nBis dann!`, `https://example.org/g/#${key}`]) expect(keyFrom(text)).toBe(key);
  for (const bad of ['', 'hallo', link.slice(0, -1), `${link}x`, 'https://example.org/g']) expect(keyFrom(bad), bad).toBeNull();
});
