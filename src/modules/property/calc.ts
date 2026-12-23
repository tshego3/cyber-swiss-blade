import { EMPTY_LEDGER, MAX_TERM_MONTHS, MAX_YEARS } from './data';
import { lastDayOfMonth, monthLabel, monthName, monthNumber, monthOfTaxYear, parseMonth, taxYearOf, type YearMonth } from './months';
import { LEDGER_ITEMS, type Ledger, type LedgerItem, type PropertyProfile, type PropertySetup, type TaxBand } from './types';

export function round2(amount: number): number {
  return Math.round(amount * 100) / 100;
}

// ---------------------------------------------------------------- Bands

export interface BandRow {
  readonly from: number;
  readonly to: number | null;
  readonly base: number;
  readonly rate: number;
}

// Each base amount is the tax on all the bands below it, so only the thresholds and rates are inputs.
export function bandRows(bands: readonly TaxBand[]): readonly BandRow[] {
  let base = 0;
  return bands.map((band, index) => {
    const next = bands[index + 1];
    const row = { from: band.from, to: next ? next.from : null, base, rate: band.rate };
    if (next) base += ((next.from - band.from) * band.rate) / 100;
    return row;
  });
}

export function bandTax(amount: number, bands: readonly TaxBand[]): number {
  if (amount <= 0) return 0;
  const row = [...bandRows(bands)].reverse().find((candidate) => amount > candidate.from);
  if (!row) return 0;
  return row.base + ((amount - row.from) * row.rate) / 100;
}

export function marginalRate(amount: number, bands: readonly TaxBand[]): number {
  const row = [...bandRows(bands)].reverse().find((candidate) => amount > candidate.from);
  return row?.rate ?? bands[0]?.rate ?? 0;
}

// The income at which the tax equals the rebate: below it, you pay no income tax.
export function taxThreshold(rebate: number, bands: readonly TaxBand[]): number {
  for (const row of bandRows(bands)) {
    if (row.rate <= 0) continue;
    const top = row.to === null ? Number.POSITIVE_INFINITY : row.base + ((row.to - row.from) * row.rate) / 100;
    if (rebate <= top) return row.from + ((rebate - row.base) * 100) / row.rate;
  }
  return 0;
}

// ---------------------------------------------------------------- Rates and bonds

export function primeRate(setup: PropertySetup): number {
  return setup.repoRate + setup.primeSpread;
}

// Banks quote a bond as prime plus or minus a margin, so the rate follows the repo rate.
export function bondRate(setup: PropertySetup, property: PropertyProfile): number {
  return Math.max(0, primeRate(setup) + property.primeMargin);
}

export function vehicleRate(setup: PropertySetup): number {
  return Math.max(0, primeRate(setup) + setup.vehicleMargin);
}

export function instalment(principal: number, ratePercent: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = ratePercent / 100 / 12;
  if (r === 0) return round2(principal / months);
  const growth = (1 + r) ** months;
  return round2((principal * r * growth) / (growth - 1));
}

export interface BondMonth {
  readonly interest: number;
  readonly capital: number;
  readonly balance: number;
}

// The bank schedule in cents. Interest is the balance times the monthly rate; an extra payment goes to capital.
export function bondSchedule(principal: number, ratePercent: number, term: number, extra = 0): readonly BondMonth[] {
  const r = ratePercent / 100 / 12;
  const pay = instalment(principal, ratePercent, term);
  const months: BondMonth[] = [];
  let balance = principal;
  for (let month = 0; month < Math.min(term, MAX_TERM_MONTHS) && balance > 0; month += 1) {
    const interest = round2(balance * r);
    const capital = Math.min(round2(pay + extra - interest), balance);
    balance = round2(balance - capital);
    months.push({ interest, capital, balance });
  }
  return months;
}

// The balance after a number of instalments from a schedule.
export function balanceAfter(principal: number, schedule: readonly BondMonth[], paid: number): number {
  if (paid <= 0) return principal;
  return schedule[Math.min(paid, schedule.length) - 1]?.balance ?? 0;
}

export interface LoanSummary {
  readonly label: string;
  readonly rate: number;
  readonly months: number;
  readonly instalment: number;
  readonly totalPaid: number;
  readonly interest: number;
}

export function loanSummary(label: string, principal: number, rate: number, months: number): LoanSummary {
  const pay = instalment(principal, rate, months);
  const totalPaid = round2(pay * months);
  return { label, rate, months, instalment: pay, totalPaid, interest: round2(totalPaid - principal) };
}

// ---------------------------------------------------------------- Purchase

export interface Purchase {
  readonly sellingPrice: number;
  readonly incentive: number;
  readonly price: number;
  readonly vatIncluded: number;
  readonly transferDuty: number;
  readonly deposit: number;
  readonly depositBalanceDue: number;
  readonly bond: number;
  readonly rate: number;
  readonly fees: number;
  readonly feesPaidByYou: number;
  readonly cashUpfront: number;
  readonly instalment: number;
  readonly monthlyCost: number;
  readonly annualCost: number;
}

export function purchase(setup: PropertySetup, property: PropertyProfile): Purchase {
  const incentive = round2((property.sellingPrice * property.incentivePercent) / 100);
  const price = round2(property.sellingPrice - incentive);
  const vatIncluded = property.sellerVatRegistered ? round2((price * setup.vatPercent) / (100 + setup.vatPercent)) : 0;
  const transferDuty = property.sellerVatRegistered ? 0 : round2(bandTax(price, setup.transferDutyBands));
  const deposit = round2((price * property.depositPercent) / 100);
  const fees = round2(property.attorneyFees + property.bondRegistrationFees + property.deedsFees + property.otherFees);
  const feesPaidByYou = property.developerPaysFees ? 0 : fees;
  const bond = round2(price - deposit);
  const rate = bondRate(setup, property);
  const pay = instalment(bond, rate, property.bondTermMonths);
  const monthlyCost = round2(pay + property.levies + property.rates + property.bondCover + property.contentsInsurance);
  return {
    sellingPrice: property.sellingPrice,
    incentive,
    price,
    vatIncluded,
    transferDuty,
    deposit,
    depositBalanceDue: Math.max(0, round2(deposit - property.reservationFee)),
    bond,
    rate,
    fees,
    feesPaidByYou,
    cashUpfront: round2(Math.max(deposit, property.reservationFee) + transferDuty + feesPaidByYou),
    instalment: pay,
    monthlyCost,
    annualCost: round2(monthlyCost * 12),
  };
}

// ---------------------------------------------------------------- Rent and cash flow

export function agentFee(rent: number, setup: PropertySetup, agentPercent: number): number {
  return (rent * agentPercent * (1 + setup.vatPercent / 100)) / 100;
}

export interface CashFlow {
  readonly rent: number;
  readonly agentFee: number;
  readonly netRent: number;
  readonly cost: number;
  readonly cashFlow: number;
  readonly breakEvenRent: number;
}

// The monthly cost defaults to the purchase-year cost. Pass the cost of a later year with the rent of that year.
export function cashFlow(setup: PropertySetup, property: PropertyProfile, rent: number, agentPercent: number, monthlyCost?: number): CashFlow {
  const fee = round2(agentFee(rent, setup, agentPercent));
  const cost = monthlyCost ?? purchase(setup, property).monthlyCost;
  const keep = 1 - (agentPercent * (1 + setup.vatPercent / 100)) / 100;
  return { rent, agentFee: fee, netRent: round2(rent - fee), cost, cashFlow: round2(rent - fee - cost), breakEvenRent: keep > 0 ? round2(cost / keep) : 0 };
}

export function grossYield(annualRent: number, price: number): number {
  return price > 0 ? (annualRent / price) * 100 : 0;
}

export type MonthFigures = Readonly<Record<LedgerItem, number>>;

const DEDUCTIBLE: readonly LedgerItem[] = ['agentFees', 'levies', 'rates', 'insurance', 'bondInterest', 'repairs', 'otherDeductible'];
const CASH_ONLY: readonly LedgerItem[] = ['bondCapital', 'bondCover', 'improvements'];
const INCOME: readonly LedgerItem[] = ['rent', 'otherIncome'];

function sumOf(figures: MonthFigures, items: readonly LedgerItem[]): number {
  return round2(items.reduce((sum, item) => sum + figures[item], 0));
}

export function monthIncome(figures: MonthFigures): number {
  return sumOf(figures, INCOME);
}

export function monthDeductions(figures: MonthFigures): number {
  return sumOf(figures, DEDUCTIBLE);
}

export function monthCashFlow(figures: MonthFigures): number {
  return round2(monthIncome(figures) - monthDeductions(figures) - sumOf(figures, CASH_ONLY));
}

function emptyFigures(): Record<LedgerItem, number> {
  return { rent: 0, otherIncome: 0, agentFees: 0, levies: 0, rates: 0, insurance: 0, bondInterest: 0, repairs: 0, otherDeductible: 0, bondCapital: 0, bondCover: 0, improvements: 0 };
}

export function totalOf(rows: readonly MonthFigures[]): MonthFigures {
  const total = emptyFigures();
  for (const row of rows) for (const item of LEDGER_ITEMS) total[item] = round2(total[item] + row[item]);
  return total;
}

// An annual amount spread over 12 months in cents, with the rounding difference in the last month.
function spread(annual: number, offset: number): number {
  const share = round2(annual / 12);
  return offset === 11 ? round2(annual - share * 11) : share;
}

function monthOrStart(value: string, setup: PropertySetup): YearMonth {
  return parseMonth(value) ?? monthOfTaxYear(setup.taxYear, setup.taxYearStartMonth, 0);
}

// The property is yours from the bond start (transfer), or from the first rent if that is earlier.
export function ownedFrom(setup: PropertySetup, property: PropertyProfile): YearMonth {
  const bond = monthOrStart(property.bondStart, setup);
  const rent = monthOrStart(property.rentStart, setup);
  return monthNumber(rent) < monthNumber(bond) ? rent : bond;
}

export function firstTaxYear(setup: PropertySetup, property: PropertyProfile): number {
  return taxYearOf(ownedFrom(setup, property), setup.taxYearStartMonth);
}

export interface MonthRow {
  readonly offset: number;
  readonly label: string;
  readonly estimate: MonthFigures;
  readonly recorded: Readonly<Partial<Record<LedgerItem, number>>>;
  readonly figures: MonthFigures;
}

export interface RentalYear {
  readonly property: PropertyProfile;
  readonly taxYear: number;
  readonly rent: number;
  readonly instalment: number;
  readonly monthlyCost: number;
  readonly closing: number;
  readonly months: readonly MonthRow[];
  readonly estimate: MonthFigures;
  readonly totals: MonthFigures;
  readonly recordedMonths: number;
  readonly income: number;
  readonly deductions: number;
  readonly profit: number;
  readonly cash: number;
  readonly cashMonth: number;
}

// One property in one tax year. A recorded amount overrides the estimate. Rent starts in the rent start month,
// costs and the bond in the bond start month. Rent and costs grow once a year from the first year you own it.
export function rentalYear(setup: PropertySetup, property: PropertyProfile, taxYearEnd: number, ledger: Ledger = EMPTY_LEDGER): RentalYear {
  const startMonth = setup.taxYearStartMonth;
  const bought = purchase(setup, property);
  const rentStart = monthNumber(monthOrStart(property.rentStart, setup));
  const bondStart = monthNumber(monthOrStart(property.bondStart, setup));
  const owned = monthNumber(ownedFrom(setup, property));
  const yearsIn = Math.max(0, taxYearEnd - firstTaxYear(setup, property));
  const rent = property.monthlyRent * (1 + setup.rentEscalation / 100) ** yearsIn;
  const costGrowth = (1 + setup.costEscalation / 100) ** yearsIn;
  const occupied = (12 - property.vacancyMonths) / 12;
  const collected = round2(rent * occupied);
  const fee = round2(agentFee(collected, setup, property.agentFeePercent));
  const schedule = bondSchedule(bought.bond, bought.rate, property.bondTermMonths);
  const recordedCells = ledger.entries.filter((entry) => entry.propertyId === property.id && entry.taxYear === taxYearEnd);
  const months = Array.from({ length: 12 }, (_, offset): MonthRow => {
    const calendar = monthOfTaxYear(taxYearEnd, startMonth, offset);
    const n = monthNumber(calendar);
    const rented = n >= rentStart;
    const isOwned = n >= owned;
    const bondMonth = n >= bondStart ? schedule[n - bondStart] : undefined;
    const estimate: MonthFigures = {
      rent: rented ? collected : 0,
      otherIncome: 0,
      agentFees: rented ? fee : 0,
      levies: isOwned ? round2(property.levies * costGrowth) : 0,
      rates: isOwned ? round2(property.rates * costGrowth) : 0,
      insurance: isOwned ? round2(property.contentsInsurance) : 0,
      bondInterest: bondMonth?.interest ?? 0,
      repairs: isOwned ? spread(property.annualRepairs * costGrowth, offset) : 0,
      otherDeductible: isOwned ? spread(property.annualOtherDeductible, offset) : 0,
      bondCapital: bondMonth?.capital ?? 0,
      bondCover: bondMonth ? round2(property.bondCover) : 0,
      improvements: 0,
    };
    const recorded: Partial<Record<LedgerItem, number>> = {};
    for (const entry of recordedCells) if (entry.month === offset) recorded[entry.item] = entry.amount;
    return { offset, label: monthLabel(calendar), estimate, recorded, figures: { ...estimate, ...recorded } };
  });
  const totals = totalOf(months.map((month) => month.figures));
  const income = monthIncome(totals);
  const deductions = monthDeductions(totals);
  const cash = monthCashFlow(totals);
  const lastMonth = monthNumber(monthOfTaxYear(taxYearEnd, startMonth, 11));
  return {
    property,
    taxYear: taxYearEnd,
    rent,
    instalment: bought.instalment,
    monthlyCost: round2(bought.instalment + (property.levies + property.rates) * costGrowth + property.bondCover + property.contentsInsurance),
    closing: lastMonth < bondStart ? bought.bond : balanceAfter(bought.bond, schedule, lastMonth - bondStart + 1),
    months,
    estimate: totalOf(months.map((month) => month.estimate)),
    totals,
    recordedMonths: months.filter((month) => Object.keys(month.recorded).length > 0).length,
    income,
    deductions,
    profit: round2(income - deductions),
    cash,
    cashMonth: round2(cash / 12),
  };
}

export interface BondState {
  readonly balance: number;
  readonly remaining: number;
  readonly rate: number;
  readonly pay: number;
}

// Where a bond stands at the end of a tax year: the balance and the instalments still to pay.
export function bondState(setup: PropertySetup, property: PropertyProfile, taxYearEnd: number): BondState {
  const bought = purchase(setup, property);
  const schedule = bondSchedule(bought.bond, bought.rate, property.bondTermMonths);
  const lastMonth = monthNumber(monthOfTaxYear(taxYearEnd, setup.taxYearStartMonth, 11));
  const paid = Math.max(0, lastMonth - monthNumber(monthOrStart(property.bondStart, setup)) + 1);
  return { balance: balanceAfter(bought.bond, schedule, paid), remaining: Math.max(0, schedule.length - paid), rate: bought.rate, pay: bought.instalment };
}

// ---------------------------------------------------------------- Portfolio

export function ownedProperties(setup: PropertySetup): readonly PropertyProfile[] {
  return setup.properties.filter((property) => property.status === 'owned');
}

export interface PortfolioYear {
  readonly taxYear: number;
  readonly rentals: readonly RentalYear[];
  readonly months: readonly MonthFigures[];
  readonly totals: MonthFigures;
  readonly recordedMonths: number;
  readonly income: number;
  readonly deductions: number;
  readonly profit: number;
  readonly cash: number;
  readonly cashMonth: number;
}

// All the properties in one tax year. SARS adds the rental profits and losses together.
export function portfolioYear(setup: PropertySetup, taxYearEnd: number, ledger: Ledger = EMPTY_LEDGER, properties = ownedProperties(setup)): PortfolioYear {
  const rentals = properties.map((property) => rentalYear(setup, property, taxYearEnd, ledger));
  const months = Array.from({ length: 12 }, (_, offset) => totalOf(rentals.flatMap((rental) => rental.months[offset]?.figures ?? [])));
  const totals = totalOf(months);
  const income = monthIncome(totals);
  const deductions = monthDeductions(totals);
  const cash = monthCashFlow(totals);
  return {
    taxYear: taxYearEnd,
    rentals,
    months,
    totals,
    recordedMonths: rentals.reduce((sum, rental) => sum + rental.recordedMonths, 0),
    income,
    deductions,
    profit: round2(income - deductions),
    cash,
    cashMonth: round2(cash / 12),
  };
}

// ---------------------------------------------------------------- Salary and tax

export function annualRebate(setup: PropertySetup): number {
  let rebate = setup.primaryRebate;
  if (setup.age >= setup.secondaryRebateAge) rebate += setup.secondaryRebate;
  if (setup.age >= setup.tertiaryRebateAge) rebate += setup.tertiaryRebate;
  return rebate;
}

export function threshold(setup: PropertySetup): number {
  return taxThreshold(annualRebate(setup), setup.incomeBands);
}

export function monthlyMedicalCredit(setup: PropertySetup): number {
  // The credit applies only when you or your employer pays medical scheme fees.
  if (setup.medicalContribution + setup.employerMedicalBenefit <= 0) return 0;
  let credit = setup.medicalCreditMain;
  if (setup.medicalDependants >= 1) credit += setup.medicalCreditFirst;
  if (setup.medicalDependants > 1) credit += (setup.medicalDependants - 1) * setup.medicalCreditOther;
  return credit;
}

export function isSeniorOrDisabled(setup: PropertySetup): boolean {
  return setup.age >= setup.secondaryRebateAge || setup.hasDisability;
}

// SARS calculates the additional medical tax credit only on assessment.
export function additionalMedicalCredit(setup: PropertySetup, taxableIncome: number): number {
  const contributions = (setup.medicalContribution + setup.employerMedicalBenefit) * 12;
  const annualCredit = monthlyMedicalCredit(setup) * 12;
  if (isSeniorOrDisabled(setup)) {
    return (setup.additionalMedicalSeniorRate / 100) * (Math.max(0, contributions - setup.additionalMedicalSeniorMultiple * annualCredit) + setup.outOfPocketMedical);
  }
  const qualifying = Math.max(0, contributions - setup.additionalMedicalMultiple * annualCredit) + setup.outOfPocketMedical - (setup.additionalMedicalIncomePercent / 100) * taxableIncome;
  return (setup.additionalMedicalRate / 100) * Math.max(0, qualifying);
}

export function taxableInterest(setup: PropertySetup): number {
  const exemption = setup.age >= setup.secondaryRebateAge ? setup.interestExemptionSenior : setup.interestExemption;
  return Math.max(0, setup.annualInterestEarned - exemption);
}

export interface Payslip {
  readonly monthlyRemuneration: number;
  readonly ytdMonths: number;
  readonly ytdTaxPaid: number;
  readonly ytdTaxDue: number;
  readonly thisMonthPaye: number;
  readonly payslipPaye: number;
  readonly projected: readonly number[];
  readonly remuneration: number;
  readonly contributions: number;
  readonly retirementCap: number;
  readonly retirementDeduction: number;
  readonly taxable: number;
  readonly tax: number;
  readonly rebate: number;
  readonly medicalCreditMonthly: number;
  readonly annualPaye: number;
  readonly monthlyPaye: number;
  readonly uif: number;
  readonly cash: number;
  readonly deductions: number;
  readonly netPay: number;
}

interface PayeYear {
  readonly retirementCap: number;
  readonly retirementDeduction: number;
  readonly taxable: number;
  readonly tax: number;
  readonly liability: number;
}

// The payroll calculation for one month: the regular earnings to date are turned into an annual equivalent (to the
// rand), annual payments such as a bonus are added as they are, and the total is taxed less the rebates and medical credits.
function payeYear(setup: PropertySetup, remuneration: number, contributions: number, months: number, annualPayments = 0): PayeYear {
  const annual = (amount: number): number => (amount * 12) / months;
  const annualRemuneration = annual(remuneration - annualPayments) + annualPayments;
  const retirementCap = Math.min((setup.retirementPercentCap / 100) * annualRemuneration, setup.retirementRandCap);
  const retirementDeduction = Math.min(annual(contributions), retirementCap);
  const taxable = Math.max(0, Math.round(annualRemuneration - retirementDeduction));
  const tax = bandTax(taxable, setup.incomeBands);
  const liability = Math.max(0, tax - annualRebate(setup) - monthlyMedicalCredit(setup) * 12);
  return { retirementCap, retirementDeduction, taxable, tax, liability };
}

// The tax due to date is that share of the year on the regular earnings, plus the full tax on the annual payments.
function taxDueToDate(setup: PropertySetup, remuneration: number, contributions: number, months: number, annualPayments: number): number {
  const regular = payeYear(setup, remuneration - annualPayments, contributions, months).liability;
  const withAnnual = annualPayments > 0 ? payeYear(setup, remuneration, contributions, months, annualPayments).liability : regular;
  return round2((regular * months) / 12 + Math.max(0, withAnnual - regular));
}

// PAYE as Sage and other payroll systems work it out: each month the tax due on the earnings to date, less the tax
// already paid. With a payslip year to date, the months after it continue from the tax actually paid.
export function payslip(setup: PropertySetup, taxYearEnd = setup.ytdTaxYear): Payslip {
  const monthlyRemuneration = setup.monthlySalary + setup.otherMonthlyTaxable + setup.employerMedicalBenefit + setup.employerRetirementBenefit + setup.employerTaxableContributions;
  const monthlyContributions = setup.pensionContribution + setup.employerRetirementBenefit;
  const done = taxYearEnd === setup.ytdTaxYear ? setup.ytdMonths : 0;
  const ytdRemuneration = done > 0 ? setup.ytdRemuneration : 0;
  const ytdAnnualPayments = done > 0 ? Math.min(setup.ytdAnnualPayments, ytdRemuneration) : 0;
  const ytdContributions = done > 0 ? setup.ytdRetirementDeductions : 0;
  const ytdTaxPaid = done > 0 ? setup.ytdTaxPaid : 0;
  const payslipPaye = done > 0 ? setup.ytdThisMonthPaye : 0;
  const ytdTaxDue = done > 0 ? taxDueToDate(setup, ytdRemuneration, ytdContributions, done, ytdAnnualPayments) : 0;
  const thisMonthPaye = done > 0 ? round2(Math.max(0, ytdTaxDue - (ytdTaxPaid - payslipPaye))) : 0;
  const projected: number[] = [];
  let paid = ytdTaxPaid;
  for (let month = done + 1; month <= 12; month += 1) {
    const due = taxDueToDate(setup, ytdRemuneration + monthlyRemuneration * (month - done), ytdContributions + monthlyContributions * (month - done), month, ytdAnnualPayments);
    const paye = round2(Math.max(0, due - paid));
    projected.push(paye);
    paid = round2(paid + paye);
  }
  const remuneration = ytdRemuneration + monthlyRemuneration * (12 - done);
  const contributions = ytdContributions + monthlyContributions * (12 - done);
  const year = payeYear(setup, remuneration, contributions, 12, ytdAnnualPayments);
  const monthlyPaye = projected[0] ?? round2(ytdTaxPaid / 12);
  const cash = setup.monthlySalary + setup.otherMonthlyTaxable;
  const uif = round2((Math.min(cash, setup.uifCeiling) * setup.uifPercent) / 100);
  const deductions = round2(monthlyPaye + uif + setup.pensionContribution + setup.medicalContribution + setup.otherNetDeductions);
  return {
    monthlyRemuneration,
    ytdMonths: done,
    ytdTaxPaid,
    ytdTaxDue,
    thisMonthPaye,
    payslipPaye,
    projected,
    remuneration,
    contributions,
    retirementCap: year.retirementCap,
    retirementDeduction: year.retirementDeduction,
    taxable: year.taxable,
    tax: year.tax,
    rebate: annualRebate(setup),
    medicalCreditMonthly: monthlyMedicalCredit(setup),
    annualPaye: paid,
    monthlyPaye,
    uif,
    cash,
    deductions,
    netPay: round2(cash - deductions),
  };
}

export interface Assessment {
  readonly taxable: number;
  readonly tax: number;
  readonly rebate: number;
  readonly medicalCredit: number;
  readonly additionalMedicalCredit: number;
  readonly total: number;
  readonly marginal: number;
  readonly retirementDeduction: number;
}

// The ITR12 for the year: salary plus rental profit (or less a rental loss) plus taxable interest.
export function assessment(setup: PropertySetup, slip: Payslip, rentalProfit: number, interest: number): Assessment {
  const before = slip.remuneration + rentalProfit + interest;
  const cap = Math.min((setup.retirementPercentCap / 100) * Math.max(slip.remuneration, before), setup.retirementRandCap);
  const retirementDeduction = Math.min(slip.contributions, cap);
  const taxable = Math.max(0, before - retirementDeduction);
  const tax = bandTax(taxable, setup.incomeBands);
  const medicalCredit = slip.medicalCreditMonthly * 12;
  const extra = additionalMedicalCredit(setup, taxable);
  return {
    taxable,
    tax,
    rebate: slip.rebate,
    medicalCredit,
    additionalMedicalCredit: extra,
    total: Math.max(0, tax - slip.rebate - medicalCredit - extra),
    marginal: marginalRate(taxable, setup.incomeBands),
    retirementDeduction,
  };
}

export function isProvisional(setup: PropertySetup, rentalProfit: number, interest: number, totalTaxable: number): boolean {
  if (totalTaxable <= threshold(setup)) return false;
  return Math.max(0, rentalProfit) + interest > setup.provisionalThreshold;
}

export interface TaxYear {
  readonly taxYear: number;
  readonly slip: Payslip;
  readonly portfolio: PortfolioYear;
  readonly interest: number;
  readonly assessment: Assessment;
  readonly balance: number;
  readonly monthlySavings: number;
  readonly provisional: boolean;
  readonly firstIrp6: number;
  readonly secondIrp6: number;
  readonly ringFenceRisk: boolean;
}

// The ITR12 for one tax year: salary plus the rental profit or loss of every property, less the PAYE.
export function taxYear(setup: PropertySetup, taxYearEnd: number, ledger: Ledger = EMPTY_LEDGER, properties = ownedProperties(setup)): TaxYear {
  const slip = payslip(setup, taxYearEnd);
  const portfolio = portfolioYear(setup, taxYearEnd, ledger, properties);
  const interest = taxableInterest(setup);
  const result = assessment(setup, slip, portfolio.profit, interest);
  const balance = result.total - slip.annualPaye;
  const firstIrp6 = round2(Math.max(0, balance) / 2);
  const topBand = setup.incomeBands[setup.incomeBands.length - 1]?.from ?? Number.POSITIVE_INFINITY;
  return {
    taxYear: taxYearEnd,
    slip,
    portfolio,
    interest,
    assessment: result,
    balance,
    monthlySavings: Math.max(0, balance) / 12,
    provisional: isProvisional(setup, portfolio.profit, interest, result.taxable),
    firstIrp6,
    secondIrp6: round2(Math.max(0, balance) - firstIrp6),
    ringFenceRisk: portfolio.profit < 0 && result.taxable - portfolio.profit > topBand,
  };
}

export function currentTaxYear(setup: PropertySetup, today: YearMonth): number {
  return taxYearOf(today, setup.taxYearStartMonth);
}

// The tax years to choose from: from the first year you owned a property to the end of the projection.
export function yearRange(setup: PropertySetup, today: YearMonth): readonly number[] {
  const current = currentTaxYear(setup, today);
  const first = Math.min(current, ...setup.properties.map((property) => firstTaxYear(setup, property)));
  const from = Math.max(first, current - MAX_YEARS);
  const to = current + setup.projectionYears - 1;
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

export interface TaxYearDates {
  readonly start: string;
  readonly end: string;
  readonly firstIrp6: string;
  readonly secondIrp6: string;
  readonly voluntaryPayment: string;
}

// SARS names a tax year by the year in which it ends. The first and last months come from the setup.
export function taxYearDates(setup: PropertySetup, endYear: number): TaxYearDates {
  const startMonth = setup.taxYearStartMonth;
  const startYear = startMonth === 1 ? endYear : endYear - 1;
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const inYear = (month: number): number => (month >= startMonth ? startYear : endYear);
  const afterYear = (month: number): number => (month > endMonth ? endYear : endYear + 1);
  const last = (year: number, month: number): string => `${lastDayOfMonth(year, month)} ${monthName(month)} ${year}`;
  return {
    start: `1 ${monthName(startMonth)} ${startYear}`,
    end: last(endYear, endMonth),
    firstIrp6: last(inYear(setup.firstIrp6Month), setup.firstIrp6Month),
    secondIrp6: last(endYear, endMonth),
    voluntaryPayment: last(afterYear(setup.voluntaryPaymentMonth), setup.voluntaryPaymentMonth),
  };
}

// Whole-percent steps between the two target yields, for the rent table.
export function yieldSteps(min: number, max: number): readonly number[] {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  const steps = [low];
  for (let value = Math.floor(low) + 1; value < high && steps.length < 100; value += 1) steps.push(value);
  if (high > low) steps.push(high);
  return steps;
}

export interface TaxMonth {
  readonly label: string;
  readonly cashFlow: number;
  readonly paye: number;
  readonly setAside: number;
  readonly payToSars: number;
  readonly saved: number;
  readonly leftAfterTax: number;
}

export interface MonthlyTax {
  readonly year: TaxYear;
  readonly months: readonly TaxMonth[];
  readonly setAsideTotal: number;
  readonly paidInYear: number;
  readonly dueAfterYear: number;
}

// How the tax on the rent is paid month by month: an equal share goes into the tax savings account, the
// IRP6 payments leave it in their months, and the rest is paid after the assessment.
export function monthlyTax(setup: PropertySetup, taxYearEnd: number, ledger: Ledger = EMPTY_LEDGER): MonthlyTax {
  const year = taxYear(setup, taxYearEnd, ledger);
  const total = round2(Math.max(0, year.balance));
  const share = round2(total / 12);
  const firstOffset = (setup.firstIrp6Month - setup.taxYearStartMonth + 12) % 12;
  const payments = new Map<number, number>();
  if (year.provisional && total > 0) {
    payments.set(firstOffset, year.firstIrp6);
    payments.set(11, round2((payments.get(11) ?? 0) + year.secondIrp6));
  }
  let saved = 0;
  const months = year.portfolio.months.map((figures, offset): TaxMonth => {
    const setAside = offset === 11 ? round2(total - share * 11) : share;
    const payToSars = payments.get(offset) ?? 0;
    saved = round2(saved + setAside - payToSars);
    const flow = monthCashFlow(figures);
    const calendar = monthOfTaxYear(taxYearEnd, setup.taxYearStartMonth, offset);
    // Months in the payslip year to date show the average PAYE already withheld; the rest show the PAYE still to come.
    const paye = offset < year.slip.ytdMonths ? round2(year.slip.ytdTaxPaid / year.slip.ytdMonths) : (year.slip.projected[offset - year.slip.ytdMonths] ?? year.slip.monthlyPaye);
    return { label: monthLabel(calendar), cashFlow: flow, paye, setAside, payToSars, saved, leftAfterTax: round2(flow - setAside) };
  });
  const paidInYear = round2([...payments.values()].reduce((sum, amount) => sum + amount, 0));
  return { year, months, setAsideTotal: total, paidInYear, dueAfterYear: round2(total - paidInYear) };
}

// ---------------------------------------------------------------- Projection

export interface PropertyPosition {
  readonly property: PropertyProfile;
  readonly value: number;
  readonly balance: number;
}

// The value grows from the purchase price once a year from the first year you own the property.
export function position(setup: PropertySetup, property: PropertyProfile, taxYearEnd: number): PropertyPosition {
  const years = taxYearEnd - firstTaxYear(setup, property) + 1;
  if (years <= 0) return { property, value: 0, balance: 0 };
  const bought = purchase(setup, property);
  return { property, value: bought.price * (1 + setup.propertyGrowth / 100) ** years, balance: rentalYear(setup, property, taxYearEnd).closing };
}

export interface ProjectionRow {
  readonly year: number;
  readonly tax: TaxYear;
  readonly monthlySavings: number;
  readonly netMonthly: number;
  readonly value: number;
  readonly balance: number;
  readonly equity: number;
  readonly callBalance: number;
}

// Each year the positive part of the net monthly effect goes into the Call account, which earns interest monthly.
export function projection(setup: PropertySetup, fromYear: number, years: number, ledger: Ledger = EMPTY_LEDGER): readonly ProjectionRow[] {
  const r = setup.callAccountRate / 100 / 12;
  const rows: ProjectionRow[] = [];
  let callBalance = 0;
  for (let index = 0; index < Math.min(years, MAX_YEARS); index += 1) {
    const end = fromYear + index;
    const tax = taxYear(setup, end, ledger);
    const monthlySavings = round2(tax.monthlySavings);
    const netMonthly = round2(tax.portfolio.cashMonth - monthlySavings);
    const deposit = Math.max(0, netMonthly);
    const growth = (1 + r) ** 12;
    callBalance = callBalance * growth + (r === 0 ? deposit * 12 : (deposit * (growth - 1)) / r);
    const positions = ownedProperties(setup).map((property) => position(setup, property, end));
    const value = positions.reduce((sum, item) => sum + item.value, 0);
    const balance = positions.reduce((sum, item) => sum + item.balance, 0);
    rows.push({ year: end, tax, monthlySavings, netMonthly, value, balance, equity: value - balance, callBalance });
  }
  return rows;
}

