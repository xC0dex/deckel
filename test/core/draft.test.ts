import { expect, test } from 'vitest';
import { check, choicesFor, draftOf, include, isChanged, newDraft, packDraft, participantsOf, press, ratesFor, toggle, typed, unpackDraft } from '../../src/app/draft';
import type { Entry, Member } from '../../src/shared/types';

const member = (id: string, position: number, hidden = false): Member => ({ id, name: id, position, hidden, rev: 1 });
const [anna, ben, cem] = [member('anna', 0), member('ben', 1), member('cem', 2)];
const pizza: Entry = { id: 'x', type: 'expense', payer: 'anna', participants: ['anna', 'ben'], cents: 5000, note: 'Pizza', at: 0, planRev: null, deleted: false, rev: 3 };

test('Neue Ausgabe gilt für alle, auch für jemanden, der gerade beitritt', () => {
  const draft = newDraft('anna');
  expect(participantsOf(draft, [anna, ben])).toEqual(['anna', 'ben']);
  expect(participantsOf(draft, [anna, ben, cem])).toEqual(['anna', 'ben', 'cem']);
});

test('Nach einer Auswahl von Hand kommt niemand still dazu', () => {
  const draft = toggle(newDraft('anna'), [anna, ben], 'ben');
  expect(participantsOf(draft, [anna, ben, cem])).toEqual(['anna']);
  expect(participantsOf(include(draft, 'cem'), [anna, ben, cem])).toEqual(['anna', 'cem']);
});

test('Beim Ändern zahlt niemand mit, der später beitrat', () => {
  expect(participantsOf(draftOf(pizza), [anna, ben, cem])).toEqual(['anna', 'ben']);
});

test('Ausgeblendete bleiben sichtbar, wenn sie zahlen oder dabei sind', () => {
  const hidden = [member('anna', 0, true), member('ben', 1, true), cem];
  expect(choicesFor(draftOf(pizza), hidden).map((m) => m.id)).toEqual(['anna', 'ben', 'cem']);
  expect(choicesFor(newDraft('anna'), hidden).map((m) => m.id)).toEqual(['anna', 'cem']);
  expect(participantsOf(newDraft('anna'), hidden)).toEqual(['cem']);
});

test('Sagt, was noch fehlt', () => {
  const draft = newDraft('anna');
  expect(check(draft, [anna]).missing).toBe('amount');
  expect(check({ ...draft, amount: '1,2,3' }, [anna]).missing).toBe('amount_invalid');
  expect(check({ ...draft, amount: '5', who: new Set() }, [anna]).missing).toBe('who');
  expect(check({ ...draft, amount: '5' }, [anna])).toEqual({ cents: 500, original: null, participants: ['anna'], missing: null });
});

const rates = { DKK: 7.4756, SEK: 11.2235 };
const taxi: Entry = { ...pizza, cents: 4682, original: { currency: 'DKK', amount: 35000, rate: 7.4756 } };

test('Fremde Währung: gerechnet wird in Euro, der Originalbetrag bleibt dabei', () => {
  const draft = { ...newDraft('anna', 'DKK'), amount: '350' };
  expect(check(draft, [anna], rates)).toEqual({ cents: 4682, original: { currency: 'DKK', amount: 35000, rate: 7.4756 }, participants: ['anna'], missing: null });
  expect(check({ ...draft, currency: 'SEK' }, [anna], rates).cents).toBe(3118);
  expect(check({ ...draft, currency: 'EUR' }, [anna], rates)).toMatchObject({ cents: 35000, original: null });
});

test('Ohne Kurs oder unter einem Cent wird nichts gebucht', () => {
  const draft = { ...newDraft('anna', 'DKK'), amount: '350' };
  expect(check(draft, [anna], {})).toMatchObject({ cents: null, missing: 'rate' });
  expect(check({ ...draft, amount: '' }, [anna], {}).missing).toBe('amount');
  expect(check({ ...draft, amount: '0,01' }, [anna], rates)).toMatchObject({ cents: null, missing: 'amount_invalid' });
});

test('Beim Ändern gilt der Kurs von damals', () => {
  const now = { DKK: 8, SEK: 12 };
  const draft = draftOf(taxi);
  expect(draft).toMatchObject({ amount: '350', currency: 'DKK' });
  expect(isChanged(draft, taxi, [anna, ben])).toBe(false);
  expect(isChanged({ ...draft, currency: 'EUR' }, taxi, [anna, ben])).toBe(true);
  expect(check(draft, [anna, ben], ratesFor(now, taxi)).cents).toBe(4682);
  expect(check({ ...draft, currency: 'SEK' }, [anna, ben], ratesFor(now, taxi)).original?.rate).toBe(12);
  expect(ratesFor(now, null)).toEqual(now);
});

test('Zifferntasten: nur gültige Beträge, höchstens 999.999,99', () => {
  const tap = (keys: string) => [...keys].reduce((amount, key) => press(amount, key), '');
  expect(tap('47,50')).toBe('47,50');
  expect(tap('47,509')).toBe('47,50');
  expect(tap(',5')).toBe('0,5');
  expect(tap('007')).toBe('7');
  expect(tap('1,,2')).toBe('1,2');
  expect(tap('1234567,891')).toBe('123456,89');
  expect(tap('12x3')).toBe('13');
  expect(tap('x')).toBe('');
});

test('Beim Ändern ersetzt die erste Ziffer den ganzen Betrag', () => {
  expect(press('52,35', '9', true)).toBe('9');
  expect(press('52,35', ',', true)).toBe('0,');
  expect(press('52,35', 'x', true)).toBe('52,3');
});

test('Tippen auf der Tastatur und Einfügen', () => {
  expect(typed('12.5', '12.')).toBe('12,5');
  expect(typed('12a', '12')).toBe('12');
  expect(typed('1.234,50 €', '')).toBe('1234,50');
  expect(typed('Quatsch', '5')).toBe('5');
  expect(typed('', '5')).toBe('');
});

test('Speichern erst nach einer echten Änderung', () => {
  const draft = draftOf(pizza);
  const all = [anna, ben, cem];
  expect(isChanged(draft, pizza, all)).toBe(false);
  expect(isChanged({ ...draft, note: ' Pizza ' }, pizza, all)).toBe(false);
  expect(isChanged({ ...draft, amount: '50,01' }, pizza, all)).toBe(true);
  expect(isChanged(toggle(draft, all, 'cem'), pizza, all)).toBe(true);
  expect(isChanged({ ...draft, payer: 'ben' }, pizza, all)).toBe(true);
});

test('Angefangene Ausgabe übersteht das Neuladen, Kaputtes und Unbekanntes nicht', () => {
  const members = [anna, ben, cem];
  const started = { ...newDraft('ben'), amount: '33,33', note: 'Halb' };
  expect(unpackDraft(packDraft(started), members)).toEqual(started);
  expect(unpackDraft(packDraft({ ...started, currency: 'SEK' }), members)?.currency).toBe('SEK');
  const picked = toggle(started, members, 'cem');
  expect(unpackDraft(packDraft(picked), members)).toEqual(picked);
  for (const bad of [null, '', '{}', 'null', packDraft(newDraft('fremd'))]) expect(unpackDraft(bad, members)).toBeNull();
});
