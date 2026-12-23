import { describe, expect, it } from 'vitest';
import {
  bandRows,
  bandTax,
  bondRate,
  bondSchedule,
  cashFlow,
  currentTaxYear,
  instalment,
  loanSummary,
  monthlyMedicalCredit,
  monthlyTax,
  payslip,
  portfolioYear,
  projection,
  purchase,
  rentalYear,
  taxYear,
  taxYearDates,
  threshold,
  yearRange,
  yieldSteps,
} from './calc';
import { EMPTY_LEDGER, exampleSetup, recordEntry } from './data';
import { lastDayOfMonth } from './months';
import type { PropertyProfile, PropertySetup } from './types';

// The worked example: a bank employee with a green bond at prime less 2.75%, bought and let from March 2026.
const DEFAULTS = exampleSetup();
const FIRST = DEFAULTS.properties[0];
if (!FIRST) throw new Error('example-setup.json has no property');
const HOME: PropertyProfile = { ...FIRST, primeMargin: -2.75 };
// The worked example's person, so the tests do not depend on the default personal figures.
const PERSON = { age: 35, monthlySalary: 30_000, otherMonthlyTaxable: 0, pensionContribution: 3_375, medicalContribution: 2_500, medicalDependants: 0, raMonthlyContribution: 1_000, lastAssessedTaxableIncome: 0 };
const setup: PropertySetup = { ...DEFAULTS, ...PERSON, properties: [HOME] };
const at = (changes: Partial<PropertySetup>): PropertySetup => ({ ...setup, ...changes });
const YEAR = 2027;

describe('SARS tables', () => {
  it('calculates each income band base amount from the thresholds and rates', () => {
    expect(bandRows(setup.incomeBands).map((row) => Math.round(row.base))).toEqual([0, 44_118, 79_998, 125_599, 185_215, 259_783, 666_339]);
  });

  it('calculates the transfer duty on the three resale examples', () => {
    expect(bandTax(930_905, setup.transferDutyBands)).toBe(0);
    expect(bandTax(1_300_000, setup.transferDutyBands)).toBeCloseTo(2_700, 2);
    expect(bandTax(1_700_000, setup.transferDutyBands)).toBeCloseTo(15_786, 2);
  });

  it('derives the tax thresholds from the rebates', () => {
    expect(threshold(setup)).toBeCloseTo(99_000, 2);
    expect(threshold(at({ age: 70 }))).toBeCloseTo(153_250, 2);
    expect(threshold(at({ age: 80 }))).toBeCloseTo(171_300, 2);
  });
});

describe('bond', () => {
  it('prices the bond at prime plus the margin', () => {
    expect(bondRate(setup, HOME)).toBe(8);
    expect(bondRate(DEFAULTS, FIRST)).toBe(10.75);
  });

  it('matches the bank instalments of the worked example', () => {
    expect([10.75, 8.25, 8].map((rate) => loanSummary('', 930_905, rate, 240).instalment)).toEqual([9_450.82, 7_931.92, 7_786.46]);
  });

  it('splits the first year into the interest and capital parts', () => {
    const year = rentalYear(setup, HOME, YEAR);
    expect(year.totals.bondInterest).toBeCloseTo(73_761.32, 1);
    expect(year.totals.bondCapital).toBeCloseTo(19_676.2, 1);
    expect(year.closing).toBeCloseTo(911_228.8, 1);
  });

  it('pays a bond with no interest in equal parts', () => {
    expect(instalment(1_200, 0, 12)).toBe(100);
  });

  it('ends the bond earlier with an extra payment', () => {
    expect(bondSchedule(930_905, 8, 240, 1_000).length).toBeLessThan(240);
  });
});

describe('purchase and cash flow', () => {
  it('applies the developer incentive and totals the monthly costs', () => {
    const result = purchase(setup, HOME);
    expect(result.price).toBe(930_905);
    expect(result.transferDuty).toBe(0);
    expect(result.monthlyCost).toBe(10_747.85);
  });

  it('charges transfer duty when the seller is not VAT-registered', () => {
    expect(purchase(setup, { ...HOME, sellerVatRegistered: false, sellingPrice: 1_300_000, incentivePercent: 0 }).transferDuty).toBe(2_700);
  });

  it('matches the cash flow scenarios and break-even rents of the worked example', () => {
    expect(cashFlow(setup, HOME, 10_000, 8)).toMatchObject({ agentFee: 920, cashFlow: -1_667.85, breakEvenRent: 11_836.84 });
    expect(cashFlow(setup, HOME, 10_000, 0)).toMatchObject({ cashFlow: -747.85, breakEvenRent: 10_747.85 });
  });
});

describe('tax', () => {
  it('calculates the monthly PAYE and take-home pay of the worked example', () => {
    const slip = payslip(setup);
    expect(slip.taxable).toBe(319_500);
    expect(slip.uif).toBe(177.12);
    expect(slip.monthlyPaye).toBe(3_427.5);
    expect(slip.netPay).toBe(20_520.38);
  });

  it('calculates the balance owed to SARS and the monthly tax savings for year 1', () => {
    const year = taxYear(setup, YEAR);
    expect(year.portfolio.profit).toBeCloseTo(3_862, 1);
    expect(year.balance).toBeCloseTo(1_004.12, 1);
    expect(year.monthlySavings).toBeCloseTo(83.68, 1);
    expect(year.provisional).toBe(false);
  });

  it('gives no medical tax credit when nobody pays medical scheme fees', () => {
    expect(monthlyMedicalCredit(at({ medicalContribution: 0, employerMedicalBenefit: 0, medicalDependants: 2 }))).toBe(0);
    expect(monthlyMedicalCredit(at({ medicalDependants: 2 }))).toBe(376 + 376 + 254);
  });

  it('builds the tax year and IRP6 dates from the setup months', () => {
    expect(taxYearDates(setup, YEAR)).toEqual({ start: '1 March 2026', end: '28 February 2027', firstIrp6: '31 August 2026', secondIrp6: '28 February 2027', voluntaryPayment: '30 September 2027' });
    expect(lastDayOfMonth(2028, 2)).toBe(29);
  });

  it('lists the target yields from the lowest to the highest', () => {
    expect(yieldSteps(10, 12)).toEqual([10, 11, 12]);
  });
});

describe('dates and properties', () => {
  it('opens on the tax year of today', () => {
    expect(currentTaxYear(setup, { year: 2026, month: 12 })).toBe(2027);
    expect(currentTaxYear(setup, { year: 2027, month: 3 })).toBe(2028);
  });

  it('lists the years from the first property to the end of the projection', () => {
    expect(yearRange(setup, { year: 2026, month: 12 })).toEqual([2027, 2028, 2029, 2030, 2031]);
  });

  it('starts the rent and the bond in their start months', () => {
    const late: PropertyProfile = { ...HOME, rentStart: '2026-12', bondStart: '2026-11' };
    const year = rentalYear({ ...setup, properties: [late] }, late, YEAR);
    expect(year.months.map((month) => month.estimate.rent)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 10_000, 10_000, 10_000]);
    expect(year.months.filter((month) => month.estimate.bondInterest > 0)).toHaveLength(4);
  });

  it('reduces the expected rent for empty months', () => {
    expect(rentalYear(setup, { ...HOME, vacancyMonths: 1 }, YEAR + 1).totals.rent).toBeCloseTo(11_000 * 11, 0);
  });

  it('adds the rental profits of all owned properties and leaves out the ones you are considering', () => {
    const second: PropertyProfile = { ...HOME, id: 'property-2', name: 'Second' };
    const single = rentalYear(setup, HOME, YEAR).profit;
    expect(portfolioYear({ ...setup, properties: [HOME, second] }, YEAR).profit).toBeCloseTo(single * 2, 1);
    expect(portfolioYear({ ...setup, properties: [HOME, { ...second, status: 'considering' }] }, YEAR).profit).toBeCloseTo(single, 1);
  });
});

describe('income and expenses', () => {
  it('replaces an estimate with a recorded amount in the rental profit and the tax', () => {
    const before = taxYear(setup, YEAR);
    const book = recordEntry(EMPTY_LEDGER, { propertyId: HOME.id, taxYear: YEAR, month: 0, item: 'repairs' }, 1_000);
    const after = taxYear(setup, YEAR, book);
    expect(after.portfolio.recordedMonths).toBe(1);
    expect(after.portfolio.profit).toBeCloseTo(before.portfolio.profit - 1_000, 2);
    expect(after.balance).toBeCloseTo(before.balance - 260, 2);
  });

  it('keeps the records of one property away from the others', () => {
    const book = recordEntry(EMPTY_LEDGER, { propertyId: 'other', taxYear: YEAR, month: 0, item: 'rent' }, 0);
    expect(rentalYear(setup, HOME, YEAR, book).recordedMonths).toBe(0);
  });
});

describe('projection and monthly tax', () => {
  it('matches the five-year tables of the worked example', () => {
    const rows = projection(setup, YEAR, 5);
    [3_862, 14_028.18, 25_230.47, 37_573.96, 51_174.36].forEach((profit, index) => expect(Math.abs((rows[index]?.tax.portfolio.profit ?? 0) - profit)).toBeLessThan(0.1));
    expect(rows.map((row) => row.monthlySavings)).toEqual([83.68, 303.94, 546.66, 814.1, 1_108.78]);
    expect(rows.map((row) => row.tax.portfolio.cashMonth)).toEqual([-1_667.85, -956.76, -170.63, 698.38, 1_658.88]);
    expect(rows.map((row) => row.tax.provisional)).toEqual([false, false, false, true, true]);
  });

  it('matches the equity growth of the worked example', () => {
    const year5 = projection(setup, YEAR, 5)[4];
    expect(year5?.value).toBeCloseTo(1_245_760.88, 1);
    expect(year5?.balance).toBeCloseTo(814_780.22, 0);
    expect(year5?.callBalance).toBeCloseTo(6_817.16, 0);
  });

  it('sets aside an equal share each month and pays after the assessment when not provisional', () => {
    const plan = monthlyTax(setup, YEAR);
    expect(plan.months[0]?.setAside).toBe(83.68);
    expect(plan.paidInYear).toBe(0);
    expect(plan.dueAfterYear).toBeCloseTo(1_004.12, 1);
  });

  it('pays the two IRP6 amounts from the savings when provisional', () => {
    const plan = monthlyTax(setup, YEAR + 3);
    expect(plan.months[5]?.payToSars).toBeCloseTo(plan.year.firstIrp6, 2);
    expect(plan.months[11]?.payToSars).toBeCloseTo(plan.year.secondIrp6, 2);
    expect(plan.months[11]?.saved).toBeCloseTo(0, 2);
  });
});

describe('payslip', () => {
  it('taxes company contributions such as GAP cover without paying them out', () => {
    const plain = payslip(setup);
    const withCover = payslip(at({ employerTaxableContributions: 200 }));
    expect(withCover.remuneration).toBe(plain.remuneration + 2_400);
    expect(withCover.monthlyPaye).toBeCloseTo(plain.monthlyPaye + 200 * 0.26, 1);
    expect(withCover.cash).toBe(plain.cash);
  });

  it('takes deductions after tax, such as an advance, from the take-home pay only', () => {
    const plain = payslip(setup);
    const withAdvance = payslip(at({ otherNetDeductions: 1_000 }));
    expect(withAdvance.monthlyPaye).toBe(plain.monthlyPaye);
    expect(withAdvance.netPay).toBe(plain.netPay - 1_000);
  });

  it('gives the same PAYE when the year to date matches the monthly figures', () => {
    const plain = payslip(setup);
    const ytd = payslip(at({ ytdTaxYear: YEAR, ytdMonths: 4, ytdRemuneration: plain.monthlyRemuneration * 4, ytdRetirementDeductions: 3_375 * 4, ytdTaxPaid: plain.monthlyPaye * 4 }), YEAR);
    expect(ytd.annualPaye).toBeCloseTo(plain.annualPaye, 0);
    expect(ytd.monthlyPaye).toBeCloseTo(plain.monthlyPaye, 1);
  });

  it('recovers a higher year to date over the months still to come, as payroll does', () => {
    const plain = payslip(setup);
    const bonus = payslip(at({ ytdTaxYear: YEAR, ytdMonths: 6, ytdRemuneration: plain.monthlyRemuneration * 6 + 20_000, ytdRetirementDeductions: 3_375 * 6, ytdTaxPaid: plain.monthlyPaye * 6 }), YEAR);
    expect(bonus.annualPaye).toBeCloseTo(plain.annualPaye + 20_000 * 0.26, 0);
    expect(bonus.monthlyPaye).toBeGreaterThan(plain.monthlyPaye);
    expect(bonus.projected).toHaveLength(6);
    expect(bonus.projected.reduce((sum, paye) => sum + paye, 0) + bonus.ytdTaxPaid).toBeCloseTo(bonus.annualPaye, 2);
  });

  it('taxes a bonus in full in its month, without annualising it, as payroll does', () => {
    const plain = payslip(setup);
    const regular = { ytdTaxYear: YEAR, ytdMonths: 6, ytdRetirementDeductions: 3_375 * 6, ytdTaxPaid: plain.monthlyPaye * 6 + 20_000 * 0.26 };
    const bonus = payslip(at({ ...regular, ytdRemuneration: plain.monthlyRemuneration * 6 + 20_000, ytdAnnualPayments: 20_000 }), YEAR);
    expect(bonus.ytdTaxDue).toBeCloseTo(plain.monthlyPaye * 6 + 20_000 * 0.26, 0);
    expect(bonus.monthlyPaye).toBeCloseTo(plain.monthlyPaye, 0);
    expect(bonus.annualPaye).toBeCloseTo(plain.annualPaye + 20_000 * 0.26, 0);
  });

  it('shows the average PAYE already paid for the months in the year to date', () => {
    const plain = payslip(setup);
    const ytd = at({ ytdTaxYear: YEAR, ytdMonths: 6, ytdRemuneration: plain.monthlyRemuneration * 6 + 20_000, ytdRetirementDeductions: 3_375 * 6, ytdTaxPaid: 30_000 });
    const plan = monthlyTax(ytd, YEAR);
    expect(plan.months[0]?.paye).toBe(5_000);
    expect(plan.months[5]?.paye).toBe(5_000);
    expect(plan.months[6]?.paye).toBe(plan.year.slip.monthlyPaye);
  });

  it('uses the tax paid as the IRP5 figure once all 12 months are paid, and only for the payslip year', () => {
    const full = at({ ytdTaxYear: YEAR, ytdMonths: 12, ytdRemuneration: 360_000, ytdRetirementDeductions: 40_500, ytdTaxPaid: 41_000 });
    expect(payslip(full, YEAR).annualPaye).toBe(41_000);
    expect(payslip(full, YEAR + 1).annualPaye).toBeCloseTo(payslip(setup, YEAR + 1).annualPaye, 2);
  });

  it('checks this month against the payslip from the tax due to date and the tax paid before it', () => {
    const plain = payslip(setup);
    const month = at({ ytdTaxYear: YEAR, ytdMonths: 4, ytdRemuneration: plain.monthlyRemuneration * 4, ytdRetirementDeductions: 3_375 * 4, ytdTaxPaid: plain.monthlyPaye * 4, ytdThisMonthPaye: plain.monthlyPaye });
    const slip = payslip(month, YEAR);
    expect(slip.ytdTaxDue).toBeCloseTo(plain.monthlyPaye * 4, 1);
    expect(slip.thisMonthPaye).toBeCloseTo(plain.monthlyPaye, 1);
  });
});
