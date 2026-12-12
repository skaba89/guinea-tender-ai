/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { amountInWords, integerInWords } from './amount-in-words';
import { calculateMargin, calculateOffer, formatAmount, normalizeDecimal, parseAmount, parseRate, priceForMargin, type OfferLine } from './financial-calculation';

const line = (id: string, quantity: string, unitPriceMinor: string, discountBasisPoints = 0): OfferLine => ({ id, reference: id, designation: id, unit: 'u', quantity, unitPriceMinor, discountBasisPoints });

test('decimal quantities are exact where floating point is not', () => {
  // 1.005 x 1000 is 1004.9999999999999 in floating point.
  expect(calculateOffer([line('a', '1.005', '1000')], 0, []).netMinor).toBe(BigInt(1005));
  expect(calculateOffer([line('a', '0.000001', '500000')], 0, []).netMinor).toBe(BigInt(1));
  expect(calculateOffer([line('a', '0.000001', '499999')], 0, []).netMinor).toBe(BigInt(0));
  expect(calculateOffer([line('a', '33.333333', '3')], 0, []).netMinor).toBe(BigInt(100));
});

test('discounts and taxes follow the documented order, each rounded half up', () => {
  const result = calculateOffer([line('a', '2.5', '1001', 1000), line('b', '3', '333')], 500, [{ id: 't1', label: 'T1', rateBasisPoints: 1800 }, { id: 't2', label: 'T2', rateBasisPoints: 250 }]);
  // a: 2502.5 -> 2503, minus 250.3 -> 250 = 2253. b: 999. subtotal 3252, minus 162.6 -> 163 = 3089.
  expect(result.lines.map(item => item.netMinor)).toEqual([BigInt(2253), BigInt(999)]);
  expect([result.subtotalMinor, result.discountMinor, result.netMinor]).toEqual([BigInt(3252), BigInt(163), BigInt(3089)]);
  // 556.02 -> 556 and 77.225 -> 77, both on the net amount.
  expect(result.taxes.map(tax => tax.amountMinor)).toEqual([BigInt(556), BigInt(77)]);
  expect(result.grossMinor).toBe(BigInt(3722));
});

test('invalid, duplicated and oversized input is refused', () => {
  for (const quantity of ['0', '-1', '1.0000001', '1e3', '', 'NaN']) expect(() => calculateOffer([line('a', quantity, '1')], 0, [])).toThrow();
  expect(() => calculateOffer([], 0, [])).toThrow();
  expect(() => calculateOffer([line('a', '1', '1'), line('a', '1', '1')], 0, [])).toThrow();
  expect(() => calculateOffer([line('a', '2', '999999999999999')], 0, [])).toThrow();
  expect(() => calculateOffer([line('a', '1', '1')], 0, [{ id: 't', label: 't', rateBasisPoints: 1 }, { id: 't', label: 't', rateBasisPoints: 1 }])).toThrow();
  expect(() => calculateOffer([line('a', '1', '1')], 10001, [])).toThrow();
});

test('margin: a missing cost is reported, a loss is negative', () => {
  const lines = [line('a', '2', '100'), line('b', '1', '50')], net = calculateOffer(lines, 0, []).netMinor;
  expect(calculateMargin(lines, { a: '60' }, net)).toMatchObject({ missing: ['b'], marginMinor: null });
  expect(calculateMargin(lines, { a: '60', b: '30' }, net)).toMatchObject({ costMinor: BigInt(150), marginMinor: BigInt(100), marginBasisPoints: 4000 });
  expect(calculateMargin(lines, { a: '160', b: '30' }, net).marginMinor).toBe(BigInt(-100));
  expect(priceForMargin('75000', 2500)).toBe('100000');
  expect(() => priceForMargin('1', 10000)).toThrow();
});

test('typed amounts are read without rounding', () => {
  expect(normalizeDecimal('1 234,50', 6)).toBe('1234.5');
  expect([parseAmount('125 000', 'GNF'), parseAmount('12,5', 'GNF'), parseAmount('12,5', 'EUR'), parseAmount('12,345', 'EUR')]).toEqual(['125000', null, '1250', null]);
  expect([parseRate('18'), parseRate('2,25'), parseRate('100,01'), parseRate('abc')]).toEqual([1800, 225, null, null]);
  expect(formatAmount('1234567', 'GNF')).toBe('1 234 567 GNF');
  expect(formatAmount('-5', 'EUR')).toBe('-0,05 EUR');
});

test('amounts in letters follow French spelling', () => {
  const expected: Record<string, string> = {
    0: 'zéro', 21: 'vingt et un', 70: 'soixante-dix', 71: 'soixante et onze', 77: 'soixante-dix-sept', 80: 'quatre-vingts', 81: 'quatre-vingt-un', 91: 'quatre-vingt-onze',
    99: 'quatre-vingt-dix-neuf', 100: 'cent', 200: 'deux cents', 201: 'deux cent un', 1000: 'mille', 80000: 'quatre-vingt mille', 200000: 'deux cent mille',
    1250000: 'un million deux cent cinquante mille', 2000000000: 'deux milliards',
  };
  for (const [value, words] of Object.entries(expected)) expect(integerInWords(BigInt(value))).toBe(words);
  expect(amountInWords('125000', 'GNF')).toBe('cent vingt-cinq mille francs guinéens');
  expect(amountInWords('3000000', 'GNF')).toBe('trois millions de francs guinéens');
  expect(amountInWords('1000000', 'EUR')).toBe('dix mille euros');
  expect(amountInWords('200000000', 'EUR')).toBe('deux millions d’euros');
  expect(amountInWords('101', 'EUR')).toBe('un euro et un centime');
});
