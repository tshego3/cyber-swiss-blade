import {
  bandTax,
  bondRate,
  bondSchedule,
  bondState,
  balanceAfter,
  firstTaxYear,
  grossYield,
  instalment,
  loanSummary,
  ownedProperties,
  position,
  primeRate,
  purchase,
  rentalYear,
  round2,
  taxYear,
  vehicleRate,
  type LoanSummary,
} from './calc';
import { EMPTY_LEDGER, MAX_YEARS } from './data';
import type { Ledger, PropertyProfile, PropertySetup } from './types';

const BISECTION_STEPS = 60;

// The rate at which the cash flows are worth nothing today. Null when the flows never change sign.
export function internalRate(flows: readonly number[]): number | null {
  const npv = (rate: number): number => flows.reduce((sum, flow, year) => sum + flow / (1 + rate) ** year, 0);
  let low = -0.99;
  let high = 10;
  if (Math.sign(npv(low)) === Math.sign(npv(high))) return null;
  for (let step = 0; step < BISECTION_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (Math.sign(npv(middle)) === Math.sign(npv(low))) low = middle;
    else high = middle;
  }
  return ((low + high) / 2) * 100;
}

export function presentValue(flows: readonly number[], ratePercent: number): number {
  return round2(flows.reduce((sum, flow, year) => sum + flow / (1 + ratePercent / 100) ** year, 0));
}

function withProperty(setup: PropertySetup, property: PropertyProfile): readonly PropertyProfile[] {
  return [...ownedProperties(setup).filter((item) => item.id !== property.id), property];
}

function withoutProperty(setup: PropertySetup, property: PropertyProfile): readonly PropertyProfile[] {
  return ownedProperties(setup).filter((item) => item.id !== property.id);
}

// The extra income tax that one property adds in a year: the tax with it less the tax without it.
function extraTax(setup: PropertySetup, property: PropertyProfile, year: number, ledger: Ledger): number {
  const withIt = taxYear(setup, year, ledger, withProperty(setup, property));
  const withoutIt = taxYear(setup, year, ledger, withoutProperty(setup, property));
  return round2(withIt.assessment.total - withoutIt.assessment.total);
}

// ---------------------------------------------------------------- Sale and capital gains tax

export interface Sale {
  readonly year: number;
  readonly value: number;
  readonly commission: number;
  readonly proceeds: number;
  readonly baseCost: number;
  readonly gain: number;
  readonly afterExclusion: number;
  readonly taxableGain: number;
  readonly capitalGainsTax: number;
  readonly bondBalance: number;
  readonly netCash: number;
}

// The taxable part of the gain is added to the other taxable income of the year of sale.
export function sale(setup: PropertySetup, property: PropertyProfile, year: number, ledger: Ledger = EMPTY_LEDGER): Sale {
  const bought = purchase(setup, property);
  const held = position(setup, property, year);
  const value = round2(held.value > 0 ? held.value : bought.price);
  const commission = round2((value * setup.sellingCommissionPercent * (1 + setup.vatPercent / 100)) / 100);
  const proceeds = round2(value - commission);
  // Bond registration is a cost of the loan, not of the property, so it is not part of the base cost.
  const transferFees = property.developerPaysFees ? 0 : property.attorneyFees + property.deedsFees + property.otherFees;
  const baseCost = round2(bought.price + bought.transferDuty + transferFees + property.improvementsCost);
  const gain = round2(proceeds - baseCost);
  const afterExclusion = gain >= 0 ? Math.max(0, gain - setup.cgtAnnualExclusion) : Math.min(0, gain + setup.cgtAnnualExclusion);
  const taxableGain = round2((afterExclusion * setup.cgtInclusionRate) / 100);
  const taxable = taxYear(setup, year, ledger, withProperty(setup, property)).assessment.taxable;
  const capitalGainsTax = round2(Math.max(0, bandTax(taxable + taxableGain, setup.incomeBands) - bandTax(taxable, setup.incomeBands)));
  const bondBalance = round2(held.balance);
  return { year, value, commission, proceeds, baseCost, gain, afterExclusion, taxableGain, capitalGainsTax, bondBalance, netCash: round2(proceeds - bondBalance - capitalGainsTax) };
}

// ---------------------------------------------------------------- Deal analyser

export interface DealYear {
  readonly year: number;
  readonly cashFlow: number;
  readonly extraTax: number;
  readonly afterTax: number;
}

export interface Deal {
  readonly cashUpfront: number;
  readonly years: readonly DealYear[];
  readonly firstYearMonthly: number;
  readonly sale: Sale;
  readonly flows: readonly number[];
  readonly irr: number | null;
  readonly npv: number;
  readonly totalBack: number;
  readonly multiple: number;
  readonly alternative: number;
  readonly grossYield: number;
  readonly dscr: number;
  readonly maxOfferForCashFlow: number;
  readonly priceForTargetYield: number;
}

function afterTaxFirstYear(setup: PropertySetup, property: PropertyProfile, ledger: Ledger): number {
  const year = firstTaxYear(setup, property) + 1;
  return round2(rentalYear(setup, property, year, ledger).cash - extraTax(setup, property, year, ledger));
}

// The highest selling price at which the first full year still breaks even after tax.
function maxOffer(setup: PropertySetup, property: PropertyProfile, ledger: Ledger): number {
  let low = 0;
  let high = Math.max(property.sellingPrice, 1) * 4;
  const breaksEven = (price: number): boolean => afterTaxFirstYear(setup, { ...property, sellingPrice: price }, ledger) >= 0;
  if (!breaksEven(low)) return 0;
  if (breaksEven(high)) return high;
  for (let step = 0; step < BISECTION_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (breaksEven(middle)) low = middle;
    else high = middle;
  }
  return round2(low);
}

// Buy, hold for the set number of years, and sell: the cash you put in, the after-tax cash each year, and the sale.
export function dealAnalysis(setup: PropertySetup, property: PropertyProfile, ledger: Ledger = EMPTY_LEDGER): Deal {
  const bought = purchase(setup, property);
  const first = firstTaxYear(setup, property);
  const years = Array.from({ length: Math.min(setup.holdYears, MAX_YEARS) }, (_, index): DealYear => {
    const year = first + index;
    const cash = rentalYear(setup, property, year, ledger).cash;
    const tax = extraTax(setup, property, year, ledger);
    return { year, cashFlow: cash, extraTax: tax, afterTax: round2(cash - tax) };
  });
  const lastYear = first + years.length - 1;
  const sold = sale(setup, property, lastYear, ledger);
  const flows = [-bought.cashUpfront, ...years.map((year, index) => (index === years.length - 1 ? year.afterTax + sold.netCash : year.afterTax))];
  const totalBack = round2(flows.slice(1).reduce((sum, flow) => sum + flow, 0));
  const annualRent = property.monthlyRent * 12;
  return {
    cashUpfront: bought.cashUpfront,
    years,
    firstYearMonthly: round2(afterTaxFirstYear(setup, property, ledger) / 12),
    sale: sold,
    flows,
    irr: internalRate(flows),
    npv: presentValue(flows, setup.targetReturn),
    totalBack,
    multiple: bought.cashUpfront > 0 ? totalBack / bought.cashUpfront : 0,
    alternative: round2(bought.cashUpfront * (1 + setup.savingsRate / 100) ** years.length),
    grossYield: grossYield(annualRent, bought.price),
    dscr: bought.instalment > 0 ? property.monthlyRent / bought.instalment : 0,
    maxOfferForCashFlow: maxOffer(setup, property, ledger),
    priceForTargetYield: setup.targetYieldMin > 0 ? round2(annualRent / (setup.targetYieldMin / 100)) : 0,
  };
}

// ---------------------------------------------------------------- Rate-rise stress test

export interface StressRow {
  readonly rise: number;
  readonly prime: number;
  readonly instalments: number;
  readonly cashFlow: number;
  readonly netMonthly: number;
  readonly shareOfPay: number;
}

// Each rise re-prices every bond on its balance and remaining term. The extra interest is deductible.
export function stressTest(setup: PropertySetup, year: number, ledger: Ledger = EMPTY_LEDGER): readonly StressRow[] {
  const base = taxYear(setup, year, ledger);
  const marginal = base.assessment.marginal / 100;
  const baseNet = round2(base.portfolio.cashMonth - base.monthlySavings);
  const bonds = ownedProperties(setup)
    .map((property) => bondState(setup, property, year))
    .filter((bond) => bond.balance > 0 && bond.remaining > 0);
  const currentPay = bonds.reduce((sum, bond) => sum + bond.pay, 0);
  return Array.from({ length: setup.stressSteps + 1 }, (_, step): StressRow => {
    const rise = step * setup.stressStepPercent;
    const instalments = round2(step === 0 ? currentPay : bonds.reduce((sum, bond) => sum + instalment(bond.balance, bond.rate + rise, bond.remaining), 0));
    const extraPay = round2(instalments - currentPay);
    const extraInterest = bonds.reduce((sum, bond) => sum + (bond.balance * rise) / 100 / 12, 0);
    const netMonthly = round2(baseNet - extraPay + extraInterest * marginal);
    return {
      rise,
      prime: primeRate(setup) + rise,
      instalments,
      cashFlow: round2(base.portfolio.cashMonth - extraPay),
      netMonthly,
      shareOfPay: base.slip.netPay > 0 ? (-netMonthly / base.slip.netPay) * 100 : 0,
    };
  });
}

// ---------------------------------------------------------------- Provisional tax (IRP6)

export interface ProvisionalPlan {
  readonly expected: number;
  readonly basicAmount: number;
  readonly estimate: number;
  readonly safeMinimum: number;
  readonly taxRequired: number;
  readonly taxCounted: number;
  readonly underEstimated: boolean;
  readonly penaltyBeforeOffset: number;
  readonly latePenalty: number;
  readonly penalty: number;
  readonly liability: number;
  readonly paye: number;
  readonly firstPayment: number;
  readonly secondPayment: number;
  readonly paid: number;
  readonly lateFirst: number;
  readonly lateSecond: number;
  readonly provisional: boolean;
}

// The basic amount is the last assessed taxable income. When that assessment is for a year that ended more than
// 18 months before this one ends, it grows by a fixed percentage for each year between them.
export function basicAmount(setup: PropertySetup, year: number): number {
  const years = year - setup.lastAssessedTaxYear;
  const uplift = years * 12 > 18 ? 1 + (setup.basicAmountUpliftPercent / 100) * years : 1;
  return round2(setup.lastAssessedTaxableIncome * uplift);
}

// The second IRP6 must not be too low. Up to the income limit, the tax on it must reach the tax on the lower of a share
// of the actual taxable income and the basic amount; above the limit, a higher share. With the payment rule, the
// estimate counts only up to the tax paid in time. The late payment penalty on the same shortfall reduces the penalty.
export function provisionalPlan(setup: PropertySetup, year: number, ledger: Ledger = EMPTY_LEDGER): ProvisionalPlan {
  const tax = taxYear(setup, year, ledger);
  const expected = round2(tax.assessment.taxable);
  const estimate = round2((expected * setup.irp6EstimatePercent) / 100);
  const credits = tax.slip.rebate + tax.slip.medicalCreditMonthly * 12;
  const basic = basicAmount(setup, year);
  const normalTax = (taxable: number): number => round2(Math.max(0, bandTax(taxable, setup.incomeBands) - credits));
  const safeMinimum =
    expected <= setup.provisionalIncomeLimit
      ? round2(Math.min((expected * setup.provisionalLowerPercent) / 100, basic))
      : round2((expected * setup.provisionalUpperPercent) / 100);
  const liability = normalTax(estimate);
  const paye = round2(tax.slip.annualPaye);
  const firstPayment = round2(Math.max(0, liability / 2 - paye / 2));
  const secondPayment = round2(Math.max(0, liability - paye - firstPayment));
  const share = setup.irp6PaidPercent / 100;
  const paid = round2((firstPayment + secondPayment) * share);
  const late = (amount: number): number => round2((amount * (1 - share) * setup.latePaymentPenaltyPercent) / 100);
  const lateFirst = late(firstPayment);
  const lateSecond = late(secondPayment);
  const taxRequired = normalTax(safeMinimum);
  const taxCounted = setup.irp6PaymentRule ? round2(Math.min(liability, paye + paid)) : liability;
  const underEstimated = taxCounted < taxRequired;
  const penaltyBeforeOffset = underEstimated ? round2(((taxRequired - taxCounted) * setup.provisionalPenaltyRate) / 100) : 0;
  const latePenalty = round2(lateFirst + lateSecond);
  return {
    expected,
    basicAmount: basic,
    estimate,
    safeMinimum,
    taxRequired,
    taxCounted,
    underEstimated,
    penaltyBeforeOffset,
    latePenalty,
    penalty: round2(Math.max(0, penaltyBeforeOffset - latePenalty)),
    liability,
    paye,
    firstPayment,
    secondPayment,
    paid,
    lateFirst,
    lateSecond,
    provisional: tax.provisional,
  };
}

// ---------------------------------------------------------------- Pay off the bond or invest

export interface PayOffOrInvest {
  readonly extra: number;
  readonly years: number;
  readonly marginal: number;
  readonly bondRate: number;
  readonly afterTaxBondRate: number;
  readonly investRate: number;
  readonly interestSaved: number;
  readonly taxLost: number;
  readonly bondLower: number;
  readonly freedValue: number;
  readonly bondGain: number;
  readonly investValue: number;
  readonly monthsSaved: number;
  readonly better: 'bond' | 'invest';
}

// On a rental bond the interest is deductible, so each rand of interest you save costs you tax at your marginal rate.
export function payOffOrInvest(setup: PropertySetup, property: PropertyProfile, year: number, ledger: Ledger = EMPTY_LEDGER): PayOffOrInvest {
  const extra = setup.extraMonthlyPayment;
  const months = Math.min(setup.holdYears, MAX_YEARS) * 12;
  const marginal = taxYear(setup, year, ledger).assessment.marginal / 100;
  const bond = bondState(setup, property, year);
  const term = Math.max(1, bond.remaining);
  const plain = bondSchedule(bond.balance, bond.rate, term);
  const faster = bondSchedule(bond.balance, bond.rate, term, extra);
  const interest = (schedule: typeof plain): number => schedule.slice(0, months).reduce((sum, month) => sum + month.interest, 0);
  const interestSaved = round2(interest(plain) - interest(faster));
  const taxLost = round2(interestSaved * marginal);
  const investRate = setup.investTaxFree ? setup.savingsRate : setup.savingsRate * (1 - marginal);
  const r = investRate / 100 / 12;
  // Both choices spend the instalment plus the extra each month. Once a bond is paid off, what it no longer
  // takes is invested until the end of the period: the instalment and the extra on the faster bond, the
  // instalment on the plain one.
  const pay = instalment(bond.balance, bond.rate, term);
  let freedValue = 0;
  for (let month = 0; month < months; month += 1) {
    const freed = (month >= faster.length ? pay + extra : 0) - (month >= plain.length ? pay : 0);
    freedValue += freed * (1 + r) ** (months - month - 1);
  }
  freedValue = round2(freedValue);
  const bondLower = round2(balanceAfter(bond.balance, plain, months) - balanceAfter(bond.balance, faster, months));
  const bondGain = round2(bondLower + freedValue - taxLost);
  const investValue = round2(r === 0 ? extra * months : (extra * ((1 + r) ** months - 1)) / r);
  return {
    extra,
    years: months / 12,
    marginal: marginal * 100,
    bondRate: bond.rate,
    afterTaxBondRate: bond.rate * (1 - marginal),
    investRate,
    interestSaved,
    taxLost,
    bondLower,
    freedValue,
    bondGain,
    investValue,
    monthsSaved: Math.max(0, plain.length - faster.length),
    better: bondGain >= investValue ? 'bond' : 'invest',
  };
}

// ---------------------------------------------------------------- Refinance

export interface Refinance {
  readonly year: number;
  readonly value: number;
  readonly balance: number;
  readonly equity: number;
  readonly newBond: number;
  readonly release: number;
  readonly newBondMax: number;
  readonly releaseMax: number;
  readonly newInstalment: number;
  readonly oldInstalment: number;
  readonly portfolioRent: number;
  readonly portfolioInstalments: number;
  readonly dscr: number;
}

export function refinance(setup: PropertySetup, property: PropertyProfile, year: number): Refinance {
  const held = position(setup, property, year);
  const bought = purchase(setup, property);
  const newBond = round2((held.value * setup.refinanceLtv) / 100);
  const newBondMax = round2((held.value * setup.refinanceLtvMax) / 100);
  const newInstalment = instalment(Math.max(newBond, held.balance), bought.rate, property.bondTermMonths);
  const others = ownedProperties(setup).filter((item) => item.id !== property.id);
  const portfolioRent = round2([property, ...others].reduce((sum, item) => sum + rentalYear(setup, item, year).rent, 0));
  const portfolioInstalments = round2(newInstalment + others.reduce((sum, item) => sum + purchase(setup, item).instalment, 0));
  return {
    year,
    value: held.value,
    balance: held.balance,
    equity: held.value - held.balance,
    newBond,
    release: Math.max(0, round2(newBond - held.balance)),
    newBondMax,
    releaseMax: Math.max(0, round2(newBondMax - held.balance)),
    newInstalment,
    oldInstalment: bought.instalment,
    portfolioRent,
    portfolioInstalments,
    dscr: portfolioInstalments > 0 ? portfolioRent / portfolioInstalments : 0,
  };
}

// ---------------------------------------------------------------- Affordability, annuity, vehicle

export interface Affordability {
  readonly grossMonthly: number;
  readonly rentCounted: number;
  readonly limit: number;
  readonly existing: number;
  readonly maxInstalment: number;
  readonly maxBond: number;
  readonly maxPrice: number;
}

// What a bank can still lend you: the instalment limit on your income less the bonds you already pay.
// The income includes the share of your rent that the bank counts.
export function affordability(setup: PropertySetup, property: PropertyProfile): Affordability {
  const grossMonthly = setup.monthlySalary + setup.otherMonthlyTaxable;
  const others = ownedProperties(setup).filter((item) => item.id !== property.id);
  const rentCounted = round2((others.reduce((sum, item) => sum + item.monthlyRent, 0) * setup.bankRentCountedPercent) / 100);
  const limit = round2(((grossMonthly + rentCounted) * setup.maxInstalmentToIncome) / 100);
  const existing = round2(others.reduce((sum, item) => sum + purchase(setup, item).instalment, 0));
  const maxInstalment = Math.max(0, round2(limit - existing));
  const r = bondRate(setup, property) / 100 / 12;
  const n = property.bondTermMonths;
  const maxBond = round2(r === 0 ? maxInstalment * n : (maxInstalment * (1 - (1 + r) ** -n)) / r);
  const financed = 1 - property.depositPercent / 100;
  return { grossMonthly, rentCounted, limit, existing, maxInstalment, maxBond, maxPrice: financed > 0 ? round2(maxBond / financed) : 0 };
}

export interface AnnuitySaving {
  readonly annualContribution: number;
  readonly deductionBefore: number;
  readonly deductionAfter: number;
  readonly taxSaving: number;
  readonly netCost: number;
}

// A retirement annuity paid outside payroll lowers the tax on assessment, up to the deduction limit. It counts for
// the whole year, so the months already in the payslip year to date get it too.
export function annuitySaving(setup: PropertySetup, year: number, ledger: Ledger = EMPTY_LEDGER): AnnuitySaving {
  const before = taxYear(setup, year, ledger);
  const ytdMonths = year === setup.ytdTaxYear ? setup.ytdMonths : 0;
  const withAnnuity: PropertySetup = {
    ...setup,
    pensionContribution: setup.pensionContribution + setup.raMonthlyContribution,
    ytdRetirementDeductions: setup.ytdRetirementDeductions + setup.raMonthlyContribution * ytdMonths,
  };
  const after = taxYear(withAnnuity, year, ledger);
  const annualContribution = round2(setup.raMonthlyContribution * 12);
  const taxSaving = round2(before.assessment.total - after.assessment.total);
  return {
    annualContribution,
    deductionBefore: round2(before.assessment.retirementDeduction),
    deductionAfter: round2(after.assessment.retirementDeduction),
    taxSaving,
    netCost: round2(annualContribution - taxSaving),
  };
}

export interface VehicleCompare {
  readonly standard: LoanSummary;
  readonly accessBond: LoanSummary;
  readonly monthlySaving: number;
  readonly totalSaving: number;
}

export function vehicleCompare(setup: PropertySetup, property: PropertyProfile): VehicleCompare {
  const standard = loanSummary('Vehicle finance', setup.vehiclePrice, vehicleRate(setup), setup.vehicleTermMonths);
  const accessBond = loanSummary(`Access bond on ${property.name}`, setup.vehiclePrice, bondRate(setup, property), setup.vehicleTermMonths);
  return { standard, accessBond, monthlySaving: round2(standard.instalment - accessBond.instalment), totalSaving: round2(standard.interest - accessBond.interest) };
}

// ---------------------------------------------------------------- General calculators

export function loanRate(setup: PropertySetup): number {
  return Math.max(0, primeRate(setup) + setup.loanPrimeMargin);
}

export interface LoanRepayment {
  readonly rate: number;
  readonly standard: LoanSummary;
  readonly extraMonths: number;
  readonly extraInterest: number;
  readonly monthsSaved: number;
  readonly interestSaved: number;
}

// A loan or bond: the instalment, the interest over the term, and what an extra payment each month saves.
export function loanRepayment(setup: PropertySetup): LoanRepayment {
  const rate = loanRate(setup);
  const standard = loanSummary('Instalment only', setup.loanAmount, rate, setup.loanTermMonths);
  const faster = bondSchedule(setup.loanAmount, rate, setup.loanTermMonths, setup.extraMonthlyPayment);
  const extraInterest = round2(faster.reduce((sum, month) => sum + month.interest, 0));
  return {
    rate,
    standard,
    extraMonths: faster.length,
    extraInterest,
    monthsSaved: Math.max(0, setup.loanTermMonths - faster.length),
    interestSaved: round2(standard.interest - extraInterest),
  };
}

export interface BuyingPower {
  readonly grossMonthly: number;
  readonly rentCounted: number;
  readonly limit: number;
  readonly existing: number;
  readonly maxInstalment: number;
  readonly maxBond: number;
  readonly maxPrice: number;
  readonly rate: number;
}

// What a bank can still lend you on your salary, after the bonds you already pay on the properties you own.
export function buyingPower(setup: PropertySetup): BuyingPower {
  const owned = ownedProperties(setup);
  const grossMonthly = setup.monthlySalary + setup.otherMonthlyTaxable;
  const rentCounted = round2((owned.reduce((sum, item) => sum + item.monthlyRent, 0) * setup.bankRentCountedPercent) / 100);
  const limit = round2(((grossMonthly + rentCounted) * setup.maxInstalmentToIncome) / 100);
  const existing = round2(owned.reduce((sum, item) => sum + purchase(setup, item).instalment, 0));
  const maxInstalment = Math.max(0, round2(limit - existing));
  const rate = loanRate(setup);
  const r = rate / 100 / 12;
  const n = setup.loanTermMonths;
  const maxBond = round2(r === 0 ? maxInstalment * n : (maxInstalment * (1 - (1 + r) ** -n)) / r);
  const financed = 1 - setup.loanDepositPercent / 100;
  return { grossMonthly, rentCounted, limit, existing, maxInstalment, maxBond, maxPrice: financed > 0 ? round2(maxBond / financed) : 0, rate };
}

export interface VehicleOptions {
  readonly standard: LoanSummary;
  readonly accessBond: LoanSummary | null;
  readonly property: PropertyProfile | null;
  readonly monthlySaving: number;
  readonly totalSaving: number;
}

// Vehicle finance, and the access bond on a property you own (the chosen one, else the first) when there is one.
export function vehicleOptions(setup: PropertySetup, chosen?: PropertyProfile): VehicleOptions {
  const owned = ownedProperties(setup);
  const property = owned.find((item) => item.id === chosen?.id) ?? owned[0] ?? null;
  if (!property) return { standard: loanSummary('Vehicle finance', setup.vehiclePrice, vehicleRate(setup), setup.vehicleTermMonths), accessBond: null, property, monthlySaving: 0, totalSaving: 0 };
  const result = vehicleCompare(setup, property);
  return { ...result, property };
}

export interface SavingsGrowth {
  readonly contributed: number;
  readonly futureValue: number;
  readonly growth: number;
  readonly todaysValue: number;
  readonly rate: number;
}

// A monthly saving with monthly growth. Taxed growth is reduced by your marginal rate. Today's value removes inflation.
export function savingsGrowth(setup: PropertySetup, year: number, ledger: Ledger = EMPTY_LEDGER): SavingsGrowth {
  const marginal = taxYear(setup, year, ledger).assessment.marginal / 100;
  const rate = setup.investTaxFree ? setup.savingsRate : setup.savingsRate * (1 - marginal);
  const months = setup.savingsYears * 12;
  const r = rate / 100 / 12;
  const futureValue = round2(r === 0 ? setup.savingsMonthly * months : (setup.savingsMonthly * ((1 + r) ** months - 1)) / r);
  const contributed = round2(setup.savingsMonthly * months);
  return { contributed, futureValue, growth: round2(futureValue - contributed), todaysValue: round2(futureValue / (1 + setup.inflationRate / 100) ** setup.savingsYears), rate };
}
