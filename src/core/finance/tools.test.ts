import { describe, expect, it } from 'vitest';
import { exampleSetup } from './data';
import { affordability, annuitySaving, basicAmount, vehicleOptions, dealAnalysis, internalRate, payOffOrInvest, presentValue, provisionalPlan, refinance, sale, stressTest, vehicleCompare } from './tools';
import type { PropertyProfile, PropertySetup } from './types';

const DEFAULTS = exampleSetup();
const FIRST = DEFAULTS.properties[0];
if (!FIRST) throw new Error('example-setup.json has no property');
const HOME: PropertyProfile = { ...FIRST, primeMargin: -2.75 };
// The worked example's person, so the tests do not depend on the default personal figures.
const PERSON = { age: 35, monthlySalary: 30_000, otherMonthlyTaxable: 0, pensionContribution: 3_375, medicalContribution: 2_500, medicalDependants: 0, raMonthlyContribution: 1_000, lastAssessedTaxableIncome: 0 };
const setup: PropertySetup = { ...DEFAULTS, ...PERSON, properties: [HOME] };
const at = (changes: Partial<PropertySetup>): PropertySetup => ({ ...setup, ...changes });
const YEAR = 2027;

describe('returns', () => {
  it('finds the rate that makes the cash flows worth nothing', () => {
    expect(internalRate([-1_000, 1_100]) ?? 0).toBeCloseTo(10, 4);
    expect(internalRate([1_000, 1_000])).toBeNull();
    expect(presentValue([-1_000, 1_100], 10)).toBeCloseTo(0, 2);
  });
});

describe('deal analyser', () => {
  it('values a deal over the holding period, including the sale', () => {
    const deal = dealAnalysis(setup, HOME);
    expect(deal.years).toHaveLength(setup.holdYears);
    expect(deal.flows[0]).toBe(-deal.cashUpfront);
    expect(deal.irr).not.toBeNull();
    expect(deal.sale.netCash).toBeGreaterThan(0);
  });

  it('finds the highest price that still breaks even after tax in the first full year', () => {
    const deal = dealAnalysis(setup, HOME);
    const atOffer = dealAnalysis(setup, { ...HOME, sellingPrice: deal.maxOfferForCashFlow });
    expect(atOffer.firstYearMonthly).toBeGreaterThanOrEqual(-0.01);
    expect(dealAnalysis(setup, { ...HOME, sellingPrice: deal.maxOfferForCashFlow * 1.05 }).firstYearMonthly).toBeLessThan(0);
  });

  it('adds the tax of a property you are considering on top of the ones you own', () => {
    const considering: PropertyProfile = { ...HOME, id: 'property-2', status: 'considering' };
    const two = { ...setup, properties: [HOME, considering] };
    expect(dealAnalysis(two, considering).years[1]?.extraTax).toBeGreaterThan(0);
  });
});

describe('sale', () => {
  it('taxes the included part of a capital gain at the marginal rate', () => {
    const result = sale(at({ cgtAnnualExclusion: 0, sellingCommissionPercent: 0 }), HOME, YEAR + 9);
    expect(result.taxableGain).toBeCloseTo((result.gain * 40) / 100, 1);
    expect(result.capitalGainsTax).toBeGreaterThan(0);
  });

  it('leaves bond registration out of the base cost', () => {
    const resale: PropertyProfile = { ...HOME, developerPaysFees: false, sellerVatRegistered: false };
    const result = sale({ ...setup, properties: [resale] }, resale, YEAR + 9);
    expect(result.baseCost).toBeCloseTo(979_900 * 0.95 + 18_000 + 1_200 + 800, 0);
  });
});

describe('stress test', () => {
  it('raises the instalment and lowers the cash flow with each rate rise', () => {
    const rows = stressTest(setup, YEAR);
    expect(rows).toHaveLength(setup.stressSteps + 1);
    expect(rows[1]?.instalments).toBeGreaterThan(rows[0]?.instalments ?? 0);
    expect(rows[3]?.netMonthly).toBeLessThan(rows[0]?.netMonthly ?? 0);
  });
});

describe('provisional tax', () => {
  it('charges no penalty when the estimate is the expected taxable income', () => {
    expect(provisionalPlan(setup, YEAR + 3).penalty).toBe(0);
  });

  it('charges the penalty rate on the tax shortfall when the estimate is too low', () => {
    const plan = provisionalPlan(at({ irp6EstimatePercent: 50, lastAssessedTaxableIncome: 400_000, lastAssessedTaxYear: YEAR + 2 }), YEAR + 3);
    expect(plan.underEstimated).toBe(true);
    expect(plan.safeMinimum).toBeCloseTo(plan.expected * 0.9, 1);
    expect(plan.penalty).toBeGreaterThan(0);
  });

  it('raises the basic amount when the assessment is more than 18 months old', () => {
    expect(basicAmount(at({ lastAssessedTaxableIncome: 100_000, lastAssessedTaxYear: YEAR + 1 }), YEAR + 3)).toBeCloseTo(116_000, 2);
    expect(basicAmount(at({ lastAssessedTaxableIncome: 100_000, lastAssessedTaxYear: YEAR + 2 }), YEAR + 3)).toBe(100_000);
  });

  it('counts only the tax paid in time under the payment rule, less the late payment penalty', () => {
    const base = { lastAssessedTaxableIncome: 400_000, lastAssessedTaxYear: YEAR + 2 };
    const paidAll = provisionalPlan(at({ ...base, irp6PaidPercent: 100 }), YEAR + 3);
    expect(paidAll.penalty).toBe(0);
    const paidHalf = provisionalPlan(at({ ...base, irp6PaidPercent: 0 }), YEAR + 3);
    expect(paidHalf.underEstimated).toBe(true);
    expect(paidHalf.penalty).toBeCloseTo(Math.max(0, paidHalf.penaltyBeforeOffset - paidHalf.latePenalty), 2);
    expect(provisionalPlan(at({ ...base, irp6PaidPercent: 0, irp6PaymentRule: false }), YEAR + 3).penaltyBeforeOffset).toBe(0);
  });

  it('accepts the basic amount when it is lower than the share of actual income', () => {
    const plan = provisionalPlan(at({ irp6EstimatePercent: 90, lastAssessedTaxableIncome: 100_000, lastAssessedTaxYear: YEAR + 2 }), YEAR + 3);
    expect(plan.safeMinimum).toBe(100_000);
    expect(plan.underEstimated).toBe(false);
  });
});

describe('bond decisions', () => {
  it('compares paying extra on a deductible bond with investing', () => {
    const result = payOffOrInvest(setup, HOME, YEAR);
    expect(result.afterTaxBondRate).toBeCloseTo(8 * 0.74, 4);
    expect(result.taxLost).toBeCloseTo(result.interestSaved * 0.26, 1);
    expect(result.monthsSaved).toBeGreaterThan(0);
  });

  it('counts the payments freed when the bond ends before the holding period', () => {
    const result = payOffOrInvest(at({ holdYears: 25 }), HOME, YEAR);
    expect(Math.abs(result.bondLower)).toBeLessThan(5);
    expect(result.freedValue).toBeGreaterThan(0);
    expect(result.bondGain).toBeGreaterThan(0);
  });

  it('releases equity up to the bank limit', () => {
    const result = refinance(setup, HOME, YEAR + 4);
    expect(result.release).toBeCloseTo(181_828.49, -1);
    expect(result.releaseMax).toBeGreaterThan(result.release);
  });

  it('subtracts the bonds you already pay from what a bank can lend', () => {
    const second: PropertyProfile = { ...HOME, id: 'property-2', status: 'considering' };
    const result = affordability({ ...setup, properties: [HOME, second] }, second);
    expect(result.limit).toBe(9_000);
    expect(result.maxInstalment).toBeCloseTo(9_000 - 7_786.46, 2);
    expect(affordability({ ...setup, bankRentCountedPercent: 50, properties: [HOME, second] }, second).limit).toBe(10_500);
  });

  it('saves tax at the marginal rate on a retirement annuity inside the limit', () => {
    expect(annuitySaving(setup, YEAR).taxSaving).toBeCloseTo(12_000 * 0.26, 0);
  });

  it('counts the retirement annuity for the whole year when a payslip year to date is entered', () => {
    const ytd = at({ ytdTaxYear: YEAR, ytdMonths: 10, ytdRemuneration: 30_000 * 10, ytdRetirementDeductions: 3_375 * 10, ytdTaxPaid: 0 });
    expect(annuitySaving(ytd, YEAR).taxSaving).toBeCloseTo(12_000 * 0.26, 0);
  });

  it('compares vehicle finance with the access bond', () => {
    const result = vehicleCompare(setup, { ...HOME, primeMargin: -2.5 });
    expect(result.standard.instalment).toBe(6_787.59);
    expect(result.accessBond.instalment).toBe(6_118.88);
  });

  it('compares vehicle finance with the access bond on the property you choose', () => {
    const second: PropertyProfile = { ...HOME, id: 'property-2', primeMargin: -1 };
    const two = { ...setup, properties: [HOME, second] };
    expect(vehicleOptions(two).property?.id).toBe(HOME.id);
    expect(vehicleOptions(two, second).accessBond?.rate).toBeCloseTo(9.75, 4);
    expect(vehicleOptions({ ...setup, properties: [] }).accessBond).toBeNull();
  });
});
