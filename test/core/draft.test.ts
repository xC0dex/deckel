import { beforeEach, expect, test } from 'vitest';
import { check, choicesFor, currencyChoices, draftOf, include, isChanged, newDraft, packDraft, participantsOf, press, ratesFor, toggle, typed, typedFee, unpackDraft, withFee } from '../../src/app/draft';
import { setLanguage } from '../../src/app/i18n';
import { createStorage } from '../../src/app/storage';
import type { Entry, Member } from '../../src/shared/types';

beforeEach(() => setLanguage('de'));

const member = (id: string, position: number, hidden = false): Member => ({ id, name: id, position, hidden, rev: 1 });
const [anna, ben, cem] = [member('anna', 0), member('ben', 1), member('cem', 2)];
const pizza: Entry = { id: 'x', type: 'expense', payer: 'anna', participants: ['anna', 'ben'], cents: 5000, note: 'Pizza', at: 0, planRev: null, deleted: false, rev: 3 };

test('A new expense covers everyone, including someone who is just joining', () => {
  const draft = newDraft('anna');
  expect(participantsOf(draft, [anna, ben])).toEqual(['anna', 'ben']);
  expect(participantsOf(draft, [anna, ben, cem])).toEqual(['anna', 'ben', 'cem']);
});

test('After a manual selection nobody is added silently', () => {
  const draft = toggle(newDraft('anna'), [anna, ben], 'ben');
  expect(participantsOf(draft, [anna, ben, cem])).toEqual(['anna']);
  expect(participantsOf(include(draft, 'cem'), [anna, ben, cem])).toEqual(['anna', 'cem']);
});

test('Editing does not charge people who joined later', () => {
  expect(participantsOf(draftOf(pizza), [anna, ben, cem])).toEqual(['anna', 'ben']);
});

test('Hidden members stay visible when they pay or take part', () => {
  const hidden = [member('anna', 0, true), member('ben', 1, true), cem];
  expect(choicesFor(draftOf(pizza), hidden).map((m) => m.id)).toEqual(['anna', 'ben', 'cem']);
  expect(choicesFor(newDraft('anna'), hidden).map((m) => m.id)).toEqual(['anna', 'cem']);
  expect(participantsOf(newDraft('anna'), hidden)).toEqual(['cem']);
});

test('Reports what is still missing', () => {
  const draft = newDraft('anna');
  expect(check(draft, [anna]).missing).toBe('amount');
  expect(check({ ...draft, amount: '1,2,3' }, [anna]).missing).toBe('amount_invalid');
  expect(check({ ...draft, amount: '5', who: new Set() }, [anna]).missing).toBe('who');
  expect(check({ ...draft, amount: '5' }, [anna])).toEqual({ cents: 500, original: null, participants: ['anna'], missing: null });
});

const rates = { DKK: 7.4756, SEK: 11.2235 };
const taxi: Entry = { ...pizza, cents: 4682, original: { currency: 'DKK', amount: 35000, rate: 7.4756 } };

test('Foreign currency: calculated in euros, the original amount is kept', () => {
  const draft = { ...newDraft('anna', 'DKK'), amount: '350' };
  expect(check(draft, [anna], rates)).toEqual({ cents: 4682, original: { currency: 'DKK', amount: 35000, rate: 7.4756 }, participants: ['anna'], missing: null });
  expect(check({ ...draft, currency: 'SEK' }, [anna], rates).cents).toBe(3118);
  expect(check({ ...draft, currency: 'EUR' }, [anna], rates)).toMatchObject({ cents: 35000, original: null });
});

test('Nothing is booked without a rate or below one cent', () => {
  const draft = { ...newDraft('anna', 'DKK'), amount: '350' };
  expect(check(draft, [anna], {})).toMatchObject({ cents: null, missing: 'rate' });
  expect(check({ ...draft, amount: '' }, [anna], {}).missing).toBe('amount');
  expect(check({ ...draft, amount: '0,01' }, [anna], rates)).toMatchObject({ cents: null, missing: 'amount_invalid' });
});

test('Editing keeps the original rate', () => {
  const now = { DKK: 8, SEK: 12 };
  const draft = draftOf(taxi);
  expect(draft).toMatchObject({ amount: '350', currency: 'DKK' });
  expect(isChanged(draft, taxi, [anna, ben])).toBe(false);
  expect(isChanged({ ...draft, currency: 'EUR' }, taxi, [anna, ben])).toBe(true);
  expect(check(draft, [anna, ben], ratesFor(now, taxi)).cents).toBe(4682);
  expect(check({ ...draft, currency: 'SEK' }, [anna, ben], ratesFor(now, taxi)).original?.rate).toBe(12);
  expect(ratesFor(now, null)).toEqual(now);
});

test('The bank fee is added in percent and rounded separately', () => {
  const draft = { ...newDraft('anna', 'DKK'), amount: '350', fee: '1,75' };
  expect(check(draft, [anna], rates)).toMatchObject({ cents: 4764, original: { currency: 'DKK', amount: 35000, rate: 7.4756, fee: 175 }, missing: null });
  expect(check({ ...draft, currency: 'EUR' }, [anna], rates)).toMatchObject({ cents: 35000, original: null });
  for (const none of ['', '0', ',']) expect(check({ ...draft, fee: none }, [anna], rates).original).toEqual(taxi.original);
});

test('The fee is taken from the last foreign expense of the same payer', () => {
  const paid = (payer: string, at: number, fee?: number, deleted = false): Entry => ({ ...taxi, payer, at, deleted, original: { ...taxi.original!, ...(fee && { fee }) } });
  const entries = [paid('anna', 1, 100), paid('anna', 3, 175), paid('anna', 4, 200, true), paid('ben', 5, 150), { ...pizza, at: 6 }];
  const draft = newDraft('anna', 'DKK');
  expect(withFee(draft, entries).fee).toBe('1,75');
  expect(withFee({ ...draft, payer: 'ben' }, entries).fee).toBe('1,50');
  expect(withFee({ ...draft, payer: 'cem' }, entries).fee).toBe('');
  expect(withFee({ ...draft, fee: '' }, entries).fee).toBe('');
  expect(withFee(draft, [...entries, paid('anna', 7)]).fee).toBe('');
  expect(withFee(draft, entries, [paid('anna', 9, 300)]).fee).toBe('1,75');
  expect(withFee(draft, [pizza], [paid('anna', 9, 300)]).fee).toBe('3');
});

test('My own fee is remembered across groups', () => {
  const values = new Map<string, string>();
  const storage = createStorage(() => ({ getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); }, removeItem: (k) => { values.delete(k); } }));
  storage.saveGroup({ key: 'old', name: 'Kopenhagen', me: 'ben' });
  storage.saveGroup({ key: 'new', name: 'Oslo', me: 'anna' });
  const group = { name: 'Kopenhagen', planRev: 1, createdAt: 0 };
  const own: Entry = { ...taxi, payer: 'ben', original: { ...taxi.original!, fee: 175 } };
  storage.saveSnapshot('old', { rev: 1, group, members: [], entries: [own, { ...own, payer: 'cem', at: 9, original: { ...taxi.original!, fee: 300 } }] });
  expect(storage.paidBy('anna')).toEqual([{ ...own, payer: 'anna' }]);
  expect(withFee(newDraft('anna', 'DKK'), [], storage.paidBy('anna')).fee).toBe('1,75');
  expect(withFee(newDraft('cem', 'DKK'), [], storage.paidBy('anna')).fee).toBe('');
});

test('Editing keeps the fee and notices changes to it', () => {
  const withBankFee: Entry = { ...taxi, cents: 4764, original: { ...taxi.original!, fee: 175 } };
  const draft = draftOf(withBankFee);
  expect(draft.fee).toBe('1,75');
  expect(isChanged(draft, withBankFee, [anna, ben])).toBe(false);
  expect(isChanged({ ...draft, fee: '' }, withBankFee, [anna, ben])).toBe(true);
  expect(withFee(draftOf(taxi), [withBankFee]).fee).toBe('');
  expect(isChanged(withFee(draftOf(pizza), [withBankFee]), pizza, [anna, ben])).toBe(false);
});

test('Fee field: at most two digits and two decimals', () => {
  expect(typedFee('1.75', '1.7')).toBe('1,75');
  expect(typedFee('1,75 %', '')).toBe('1,75');
  for (const bad of ['175', '1,755', '-1', 'a']) expect(typedFee(bad, '1')).toBe('1');
});

test('Digit keys: only valid amounts, at most 999,999.99', () => {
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

test('When editing, the first digit replaces the whole amount', () => {
  expect(press('52,35', '9', true)).toBe('9');
  expect(press('52,35', ',', true)).toBe('0,');
  expect(press('52,35', 'x', true)).toBe('52,3');
});

test('Currencies without decimals: no decimal key, more digits', () => {
  const tap = (keys: string) => [...keys].reduce((amount, key) => press(amount, key, false, 'IDR'), '');
  expect(tap('1500,5')).toBe('15005');
  expect(tap('1234567890')).toBe('123456789');
  expect(typed('1.500.000', '', 'IDR')).toBe('1500000');
  const draft = { ...newDraft('anna', 'JPY'), amount: '1500' };
  expect(check(draft, [anna], { JPY: 173.21 })).toMatchObject({ cents: 866, original: { currency: 'JPY', amount: 150000, rate: 173.21 }, missing: null });
  expect(check({ ...draft, amount: '15,50' }, [anna], { JPY: 173.21 }).missing).toBe('amount_invalid');
  expect(isChanged(draftOf({ ...taxi, original: { currency: 'JPY', amount: 150000, rate: 173.21 } }), { ...taxi, original: { currency: 'JPY', amount: 150000, rate: 173.21 } }, [anna, ben])).toBe(false);
});

test('Currencies used in the group come first, the latest on top, the rest by name', () => {
  const paid = (currency: 'DKK' | 'JPY' | 'USD', at: number, deleted = false): Entry => ({ ...taxi, at, deleted, original: { currency, amount: 100, rate: 1 } });
  const { used, others } = currencyChoices([paid('DKK', 1), paid('JPY', 3), paid('DKK', 2), paid('USD', 4, true), pizza], (code) => code, 'de-DE');
  expect(used).toEqual(['JPY', 'DKK']);
  expect(others).toHaveLength(27);
  expect(others.slice(0, 3)).toEqual(['AUD', 'BRL', 'CAD']);
});

test('Typing and pasting', () => {
  expect(typed('12.5', '12.')).toBe('12,5');
  expect(typed('12a', '12')).toBe('12');
  expect(typed('1.234,50 €', '')).toBe('1234,50');
  expect(typed('Quatsch', '5')).toBe('5');
  expect(typed('', '5')).toBe('');
});

test('Saving requires an actual change', () => {
  const draft = draftOf(pizza);
  const all = [anna, ben, cem];
  expect(isChanged(draft, pizza, all)).toBe(false);
  expect(isChanged({ ...draft, note: ' Pizza ' }, pizza, all)).toBe(false);
  expect(isChanged({ ...draft, amount: '50,01' }, pizza, all)).toBe(true);
  expect(isChanged(toggle(draft, all, 'cem'), pizza, all)).toBe(true);
  expect(isChanged({ ...draft, payer: 'ben' }, pizza, all)).toBe(true);
});

test('A started expense survives a reload, broken or unknown data does not', () => {
  const members = [anna, ben, cem];
  const started = { ...newDraft('ben'), amount: '33,33', note: 'Halb' };
  expect(unpackDraft(packDraft(started), members)).toEqual(started);
  expect(unpackDraft(packDraft({ ...started, currency: 'SEK' }), members)?.currency).toBe('SEK');
  expect(unpackDraft(packDraft({ ...started, fee: '1,75' }), members)?.fee).toBe('1,75');
  const picked = toggle(started, members, 'cem');
  expect(unpackDraft(packDraft(picked), members)).toEqual(picked);
  for (const bad of [null, '', '{}', 'null', packDraft(newDraft('stranger'))]) expect(unpackDraft(bad, members)).toBeNull();
});

test('English input uses a decimal point', () => {
  setLanguage('en');
  expect([...'47.509'].reduce((amount, key) => press(amount, key), '')).toBe('47.50');
  expect(press('', '.')).toBe('0.');
  expect(typed('1,234.50', '')).toBe('1234.50');
  expect(typed('12,5', '12,')).toBe('12.5');
  expect(draftOf({ ...pizza, cents: 5235 }).amount).toBe('52.35');
  expect(isChanged(draftOf({ ...pizza, cents: 5235 }), { ...pizza, cents: 5235 }, [anna, ben])).toBe(false);
});
