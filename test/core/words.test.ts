import { expect, test } from 'vitest';
import { byDay, dayOf, eachText, effectOn, forWhom, historyText, paidText, signed, transferText } from '../../src/app/words';
import type { Entry, HistoryItem, Member } from '../../src/shared/types';

const names = ['Anna', 'Ben', 'Cem', 'Dilara', 'Eva'];
const members: Member[] = names.map((name, position) => ({ id: name[0]!.toLowerCase(), name, position, hidden: false, rev: 1 }));
const circle = { members, me: 'a' };
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

test('Für wen: kurz und eindeutig', () => {
  expect(forWhom(circle, ['a', 'b', 'c', 'd', 'e'])).toBe('alle');
  expect(forWhom(circle, ['a'])).toBe('dich');
  expect(forWhom(circle, ['a', 'b'])).toBe('dich und Ben');
  expect(forWhom(circle, ['a', 'b', 'c', 'd'])).toBe('alle außer Eva');
  expect(forWhom(circle, ['b', 'c', 'd', 'e'])).toBe('alle außer dir');
  expect(forWhom(circle, ['b', 'c', 'd'])).toBe('3 Leute');
  // Ausgeblendete zählen bei "alle" nicht mit.
  const hidden = { me: 'a', members: members.map((m) => ({ ...m, hidden: m.id > 'b' })) };
  expect(forWhom(hidden, ['a', 'b'])).toBe('alle');
  expect(forWhom(hidden, ['b'])).toBe('Ben');
});

test('Zeilen der Liste: für wen nur, wenn nicht alle dabei sind', () => {
  const all = ['a', 'b', 'c', 'd', 'e'];
  expect(plain(paidText(circle, { payer: 'b', participants: all, cents: 4750 }))).toBe('Ben hat 47,50 € bezahlt');
  expect(plain(paidText(circle, { payer: 'a', participants: ['a', 'b'], cents: 4750 }))).toBe('Du hast 47,50 € bezahlt, für dich und Ben');
  expect(plain(paidText(circle, { payer: 'b', participants: all, cents: 4682, original: { currency: 'DKK', amount: 35000, rate: 7.4756 } }))).toBe('Ben hat 350,00 DKK bezahlt');
  expect(plain(transferText(circle, { payer: 'e', participants: ['a'], cents: 2000 }))).toBe('Eva hat dir 20,00 € überwiesen');
});

test('Wirkung auf mich', () => {
  expect(effectOn('a', { payer: 'a', participants: ['a', 'b', 'c'], cents: 1000 })).toBe(666);
  expect(effectOn('b', { payer: 'a', participants: ['a', 'b', 'c'], cents: 1000 })).toBe(-333);
  expect(effectOn('d', { payer: 'a', participants: ['a', 'b'], cents: 1000 })).toBeNull();
  expect(effectOn('a', { payer: 'a', participants: ['a'], cents: 1000 })).toBe(0);
  expect(plain(signed(-800))).toBe('−8,00 €');
});

test('Text neben dem Betrag', () => {
  const text = (payer: string, participants: string[], cents: number) => plain(eachText(circle, { payer, participants, cents }));
  expect(text('a', ['a', 'b'], 1900)).toBe('je 9,50 €');
  expect(text('a', ['a', 'b', 'c'], 1000)).toBe('je rund 3,33 €');
  expect(text('a', ['b'], 4750)).toBe('Ben schuldet dir 47,50 €');
  expect(text('b', ['a'], 4750)).toBe('Du schuldest Ben 47,50 €');
  expect(text('b', ['b'], 4750)).toBe('Betrifft sonst niemanden');
  expect(text('b', [], 4750)).toBe('');
});

test('Tage', () => {
  const now = new Date(2026, 11, 31, 0, 5).getTime();
  expect(dayOf(new Date(2026, 11, 31, 0, 1).getTime(), now)).toBe('Heute');
  expect(dayOf(new Date(2026, 11, 30, 23, 59).getTime(), now)).toBe('Gestern');
  expect(dayOf(new Date(2026, 11, 28).getTime(), now)).toBe('Mo., 28. Dezember');
  expect(dayOf(new Date(2025, 11, 28).getTime(), now)).toContain('2025');
  expect(byDay([{ at: now }, { at: now - 1 }, { at: now - 864e5 }], now).map((d) => [d.day, d.items.length])).toEqual([['Heute', 2], ['Gestern', 1]]);
});

test('Verlauf spricht mich mit du an und zeigt nur Beträge, die stimmen', () => {
  const entry: Entry = { id: 'x', type: 'expense', payer: 'a', participants: ['a'], cents: 1400, note: 'Eis', at: 0, planRev: null, deleted: false, rev: 5 };
  const item = (value: Partial<HistoryItem>): HistoryItem => ({ rev: 5, at: 0, actor: 'a', action: 'entry_added', target: 'x', ...value });
  const text = (value: Partial<HistoryItem>, e: Entry | undefined = entry) => plain(historyText(circle, item(value), e));
  expect(text({})).toBe('Du hast „Eis“ (14,00 €) eingetragen');
  expect(text({ rev: 3, actor: 'b' })).toBe('Ben hat „Eis“ eingetragen');
  expect(text({ action: 'member_added', target: 'a' }, undefined)).toBe('Du bist beigetreten');
  expect(text({ action: 'member_added', actor: 'b', target: 'a' }, undefined)).toBe('Ben hat dich hinzugefügt');
  expect(text({ action: 'member_changed', target: 'b' }, undefined)).toBe('Du hast die Angaben von Ben geändert');
  expect(text({ action: 'entry_deleted', actor: null }, { ...entry, type: 'payment' })).toBe('Jemand hat eine Überweisung (14,00 €) zurückgenommen');
});
