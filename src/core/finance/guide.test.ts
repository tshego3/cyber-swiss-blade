import { describe, expect, it } from 'vitest';
import { EMPTY_LEDGER, exampleSetup, recordEntry } from './data';
import { GLOSSARY } from './glossary';
import { setupGuide } from './guide';
import { helpFor } from './parts';
import type { PropertySetup } from './types';

const EXAMPLE = exampleSetup();
const FIRST = EXAMPLE.properties[0];
if (!FIRST) throw new Error('example-setup.json has no property');
const YEAR = 2027;

describe('getting started', () => {
  it('asks for the pay and the property while the example figures are in place', () => {
    const guide = setupGuide(EXAMPLE, EMPTY_LEDGER, EXAMPLE, YEAR);
    expect(guide.ready).toBe(false);
    expect(guide.steps.filter((step) => !step.optional && !step.done).map((step) => step.id)).toEqual(['pay', 'properties']);
  });

  it('is ready once the pay and an owned property are your own', () => {
    const mine: PropertySetup = { ...EXAMPLE, monthlySalary: EXAMPLE.monthlySalary + 1_000, properties: [{ ...FIRST, name: 'Unit 12', status: 'owned' }] };
    const guide = setupGuide(mine, EMPTY_LEDGER, EXAMPLE, YEAR);
    expect(guide.ready).toBe(true);
    expect(guide.requiredDone).toBe(guide.required);
  });

  it('asks you to mark a property as owned when you only consider them', () => {
    const considering: PropertySetup = { ...EXAMPLE, properties: [{ ...FIRST, name: 'Unit 12', status: 'considering' }] };
    expect(setupGuide(considering, EMPTY_LEDGER, EXAMPLE, YEAR).steps.find((step) => step.id === 'owned')?.done).toBe(false);
  });

  it('lets Personal tax be ready without a property once the example one is removed', () => {
    const noProperty: PropertySetup = { ...EXAMPLE, monthlySalary: EXAMPLE.monthlySalary + 1_000, properties: [] };
    expect(setupGuide(noProperty, EMPTY_LEDGER, EXAMPLE, YEAR, 'tax').ready).toBe(true);
    expect(setupGuide(noProperty, EMPTY_LEDGER, EXAMPLE, YEAR).ready).toBe(false);
    const withExample: PropertySetup = { ...EXAMPLE, monthlySalary: EXAMPLE.monthlySalary + 1_000 };
    expect(setupGuide(withExample, EMPTY_LEDGER, EXAMPLE, YEAR, 'tax').ready).toBe(false);
  });

  it('marks the optional steps done when the payslip and the records are in', () => {
    const withPayslip: PropertySetup = { ...EXAMPLE, ytdTaxYear: YEAR, ytdMonths: 10 };
    const book = recordEntry(EMPTY_LEDGER, { propertyId: FIRST.id, taxYear: YEAR, month: 0, item: 'rent' }, 10_000);
    const steps = setupGuide(withPayslip, book, EXAMPLE, YEAR).steps;
    expect(steps.find((step) => step.id === 'payslip')?.done).toBe(true);
    expect(steps.find((step) => step.id === 'records')?.done).toBe(true);
  });
});

describe('help', () => {
  it('explains bond interest and bond capital in plain words', () => {
    expect(helpFor('Bond interest')).toBe('bondInterest');
    expect(helpFor('Less: bond interest (deductible)')).toBe('bondInterest');
    expect(helpFor('Bond capital')).toBe('bondCapital');
    expect(GLOSSARY.bondCapital.text).toContain('not a tax deduction');
  });

  it('matches common terms and leaves out the tenant deposit', () => {
    expect(helpFor('Cash flow / month')).toBe('cashFlow');
    expect(helpFor('Fringe Benefits: Medical Aid Benefit')).toBe('fringeBenefit');
    expect(helpFor('Tenant deposit (months of rent)')).toBeNull();
    expect(helpFor('Your age')).toBeNull();
    expect(helpFor('Improvements so far (capital cost)')).toBe('improvements');
    expect(helpFor('Annual repairs (not improvements)')).toBe('repairs');
    expect(helpFor('Remuneration so far')).toBe('payslipYtd');
  });
});
