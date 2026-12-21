import { describe, expect, it } from 'vitest';
import { EMPTY_LEDGER, MAX_YEARS, clearMonth, dropProperty, exampleSetup, formatRand, newProperty, parseLedger, parseSetup, recordEntry, sanitiseSetup } from './data';

const EXAMPLE = exampleSetup();
const FIRST = EXAMPLE.properties[0];
if (!FIRST) throw new Error('example-setup.json has no property');

describe('property setup', () => {
  it('fills fields that an older saved setup does not have', () => {
    const older: Record<string, unknown> = { ...EXAMPLE, monthlySalary: 40_000 };
    delete older.holdYears;
    expect(parseSetup(older)).toEqual({ ...EXAMPLE, monthlySalary: 40_000 });
  });

  it('moves a setup saved with one property into the list of properties', () => {
    const legacy: Record<string, unknown> = { ...EXAMPLE, sellingPrice: 1_200_000, monthlyRent: 12_500 };
    delete legacy.properties;
    expect(parseSetup(legacy)?.properties).toEqual([{ ...FIRST, sellingPrice: 1_200_000, monthlyRent: 12_500 }]);
  });

  it('rejects a file that is not a setup', () => {
    expect(parseSetup('rent')).toBeNull();
    expect(parseSetup({ ...EXAMPLE, monthlySalary: 'thirty thousand' })).toBeNull();
    expect(parseSetup({ ...EXAMPLE, incomeBands: [{ from: 0 }] })).toBeNull();
  });

  it('keeps values in a range the calculations can use', () => {
    const clean = sanitiseSetup({ ...EXAMPLE, projectionYears: 500, age: -3, properties: [{ ...FIRST, bondTermMonths: 0, vacancyMonths: 20, bondStart: 'soon', name: '  ' }] });
    expect(clean).toMatchObject({ projectionYears: MAX_YEARS, age: 0 });
    expect(clean.properties[0]).toMatchObject({ bondTermMonths: 1, vacancyMonths: 12, bondStart: '2026-03', name: 'Property' });
  });

  it('sorts the tax bands by their start', () => {
    const clean = sanitiseSetup({ ...EXAMPLE, incomeBands: [{ from: 245_100, rate: 26 }, { from: 0, rate: 18 }] });
    expect(clean.incomeBands).toEqual([{ from: 0, rate: 18 }, { from: 245_100, rate: 26 }]);
  });

  it('creates a new property you are considering from the example figures', () => {
    const created = newProperty('abc', 'Flat 2', { year: 2027, month: 6 });
    expect(created).toMatchObject({ id: 'abc', name: 'Flat 2', status: 'considering', bondStart: '2027-06', rentStart: '2027-06', sellingPrice: FIRST.sellingPrice });
  });

  it('formats rand amounts', () => {
    expect(formatRand(10_747.85)).toBe('R10,747.85');
    expect(formatRand(-1_667.849)).toBe('-R1,667.85');
    expect(formatRand(-0.001)).toBe('R0.00');
  });
});

describe('income and expenses storage', () => {
  it('gives entries saved before there were several properties to the first property', () => {
    const parsed = parseLedger({ entries: [{ taxYear: 2027, month: 2, item: 'rent', amount: 9_500 }, { taxYear: 2027, month: 12, item: 'rent', amount: 1 }] }, 'home');
    expect(parsed?.entries).toEqual([{ propertyId: 'home', taxYear: 2027, month: 2, item: 'rent', amount: 9_500 }]);
    expect(parseLedger({ entries: [{ propertyId: 'home', taxYear: 2027, month: 0, item: 'salary', amount: 1 }] }, 'home')).toBeNull();
  });

  it('replaces, removes, and clears recorded amounts', () => {
    const cell = { propertyId: 'home', taxYear: 2027, month: 0, item: 'levies' as const };
    const once = recordEntry(EMPTY_LEDGER, cell, 1_800);
    expect(recordEntry(once, cell, 1_900).entries).toEqual([{ ...cell, amount: 1_900 }]);
    expect(recordEntry(once, cell, null).entries).toEqual([]);
    expect(clearMonth(recordEntry(once, { ...cell, item: 'rent' }, 10_000), 'home', 2027, 0).entries).toEqual([]);
    expect(dropProperty(recordEntry(once, { ...cell, propertyId: 'flat' }, 5), 'home').entries).toEqual([{ ...cell, propertyId: 'flat', amount: 5 }]);
  });
});
