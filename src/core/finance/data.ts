import { deleteMeta, getMeta, setMeta } from '../db';
import { matchesShape } from '../shape';
import { isJsonObject, type JsonObject, type JsonValue } from '../../../shared/protocol';
import exampleFile from './example-setup.json';
import { formatMonth, parseMonth, type YearMonth } from './months';
import { LEDGER_SHAPE, PROPERTY_SHAPE, SETUP_SHAPE, type Ledger, type LedgerEntry, type PropertyProfile, type PropertySetup, type TaxBand } from './types';

export const MAX_TERM_MONTHS = 600;
export const MAX_YEARS = 30;
export const MAX_BANDS = 12;
export const MAX_PROPERTIES = 20;

const SETUP_META = 'property-setup';
const LEDGER_META = 'property-ledger';
const MAX_LEDGER_ENTRIES = MAX_PROPERTIES * MAX_YEARS * 12 * 12;

// Input guards, not tax figures: they stop a half-typed value from breaking a table or a loop.
const MAX_AMOUNT = 1e12;
const MAX_AGE = 130;
const MAX_DEPENDANTS = 50;
const MAX_CHANGE_PERCENT = 1_000;
const MAX_NAME = 60;

export interface SetupError {
  readonly type: 'SetupError';
  readonly message: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function whole(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

const money = (value: number): number => clamp(value, 0, MAX_AMOUNT);
const percent = (value: number): number => clamp(value, 0, 100);
const change = (value: number): number => clamp(value, -100, MAX_CHANGE_PERCENT);
const month = (value: number): number => whole(value, 1, 12);
const count = (value: number): number => clamp(value, 0, MAX_AMOUNT);

function sanitiseBands(bands: readonly TaxBand[]): readonly TaxBand[] {
  return bands
    .slice(0, MAX_BANDS)
    .map((band) => ({ from: clamp(band.from, 0, MAX_AMOUNT), rate: clamp(band.rate, 0, 100) }))
    .sort((a, b) => a.from - b.from);
}

function sanitiseMonth(value: string, fallback: YearMonth): string {
  return formatMonth(parseMonth(value) ?? fallback);
}

export function sanitiseProperty(property: PropertyProfile, fallbackStart: YearMonth): PropertyProfile {
  return {
    ...property,
    name: property.name.trim().slice(0, MAX_NAME) || 'Property',
    sellingPrice: money(property.sellingPrice),
    incentivePercent: percent(property.incentivePercent),
    depositPercent: percent(property.depositPercent),
    reservationFee: money(property.reservationFee),
    attorneyFees: money(property.attorneyFees),
    bondRegistrationFees: money(property.bondRegistrationFees),
    deedsFees: money(property.deedsFees),
    otherFees: money(property.otherFees),
    primeMargin: clamp(property.primeMargin, -100, 100),
    bondTermMonths: whole(property.bondTermMonths, 1, MAX_TERM_MONTHS),
    bondStart: sanitiseMonth(property.bondStart, fallbackStart),
    rentStart: sanitiseMonth(property.rentStart, fallbackStart),
    monthlyRent: money(property.monthlyRent),
    vacancyMonths: clamp(property.vacancyMonths, 0, 12),
    agentFeePercent: percent(property.agentFeePercent),
    levies: money(property.levies),
    rates: money(property.rates),
    contentsInsurance: money(property.contentsInsurance),
    bondCover: money(property.bondCover),
    annualRepairs: money(property.annualRepairs),
    annualOtherDeductible: money(property.annualOtherDeductible),
    improvementsCost: money(property.improvementsCost),
  };
}

// Keeps every value in a range the calculations can use, so a half-typed field never breaks a table.
export function sanitiseSetup(setup: PropertySetup): PropertySetup {
  const startMonth = month(setup.taxYearStartMonth);
  const taxYear = whole(setup.taxYear, 1, 9_999);
  const fallbackStart: YearMonth = { year: startMonth === 1 ? taxYear : taxYear - 1, month: startMonth };
  return {
    ...setup,
    taxYear,
    taxYearStartMonth: startMonth,
    incomeBands: sanitiseBands(setup.incomeBands),
    transferDutyBands: sanitiseBands(setup.transferDutyBands),
    primaryRebate: money(setup.primaryRebate),
    secondaryRebate: money(setup.secondaryRebate),
    tertiaryRebate: money(setup.tertiaryRebate),
    secondaryRebateAge: whole(setup.secondaryRebateAge, 0, MAX_AGE),
    tertiaryRebateAge: whole(setup.tertiaryRebateAge, 0, MAX_AGE),
    medicalCreditMain: money(setup.medicalCreditMain),
    medicalCreditFirst: money(setup.medicalCreditFirst),
    medicalCreditOther: money(setup.medicalCreditOther),
    additionalMedicalMultiple: count(setup.additionalMedicalMultiple),
    additionalMedicalRate: percent(setup.additionalMedicalRate),
    additionalMedicalIncomePercent: percent(setup.additionalMedicalIncomePercent),
    additionalMedicalSeniorMultiple: count(setup.additionalMedicalSeniorMultiple),
    additionalMedicalSeniorRate: percent(setup.additionalMedicalSeniorRate),
    retirementPercentCap: percent(setup.retirementPercentCap),
    retirementRandCap: money(setup.retirementRandCap),
    interestExemption: money(setup.interestExemption),
    interestExemptionSenior: money(setup.interestExemptionSenior),
    provisionalThreshold: money(setup.provisionalThreshold),
    provisionalPenaltyRate: percent(setup.provisionalPenaltyRate),
    provisionalLowerPercent: percent(setup.provisionalLowerPercent),
    provisionalUpperPercent: percent(setup.provisionalUpperPercent),
    provisionalIncomeLimit: money(setup.provisionalIncomeLimit),
    lastAssessedTaxableIncome: money(setup.lastAssessedTaxableIncome),
    lastAssessedTaxYear: whole(setup.lastAssessedTaxYear, 1, 9_999),
    basicAmountUpliftPercent: percent(setup.basicAmountUpliftPercent),
    irp6EstimatePercent: clamp(setup.irp6EstimatePercent, 0, MAX_CHANGE_PERCENT),
    irp6PaidPercent: percent(setup.irp6PaidPercent),
    latePaymentPenaltyPercent: percent(setup.latePaymentPenaltyPercent),
    cgtInclusionRate: percent(setup.cgtInclusionRate),
    cgtAnnualExclusion: money(setup.cgtAnnualExclusion),
    firstIrp6Month: month(setup.firstIrp6Month),
    voluntaryPaymentMonth: month(setup.voluntaryPaymentMonth),
    uifPercent: percent(setup.uifPercent),
    uifCeiling: money(setup.uifCeiling),
    vatPercent: percent(setup.vatPercent),
    age: whole(setup.age, 0, MAX_AGE),
    medicalDependants: whole(setup.medicalDependants, 0, MAX_DEPENDANTS),
    outOfPocketMedical: money(setup.outOfPocketMedical),
    monthlySalary: money(setup.monthlySalary),
    otherMonthlyTaxable: money(setup.otherMonthlyTaxable),
    pensionContribution: money(setup.pensionContribution),
    medicalContribution: money(setup.medicalContribution),
    employerMedicalBenefit: money(setup.employerMedicalBenefit),
    employerRetirementBenefit: money(setup.employerRetirementBenefit),
    employerTaxableContributions: money(setup.employerTaxableContributions),
    otherNetDeductions: money(setup.otherNetDeductions),
    ytdTaxYear: whole(setup.ytdTaxYear, 1, 9_999),
    ytdMonths: whole(setup.ytdMonths, 0, 12),
    ytdRemuneration: money(setup.ytdRemuneration),
    ytdAnnualPayments: money(setup.ytdAnnualPayments),
    ytdRetirementDeductions: money(setup.ytdRetirementDeductions),
    ytdTaxPaid: money(setup.ytdTaxPaid),
    ytdThisMonthPaye: money(setup.ytdThisMonthPaye),
    annualInterestEarned: money(setup.annualInterestEarned),
    repoRate: percent(setup.repoRate),
    primeSpread: percent(setup.primeSpread),
    vehicleMargin: clamp(setup.vehicleMargin, -100, 100),
    extraMonthlyPayment: money(setup.extraMonthlyPayment),
    placementFeeMonths: count(setup.placementFeeMonths),
    renewalFeeMonths: count(setup.renewalFeeMonths),
    leaseDepositMonths: count(setup.leaseDepositMonths),
    leaseDepositMaxMonths: count(setup.leaseDepositMaxMonths),
    projectionYears: whole(setup.projectionYears, 1, MAX_YEARS),
    rentEscalation: change(setup.rentEscalation),
    costEscalation: change(setup.costEscalation),
    propertyGrowth: change(setup.propertyGrowth),
    callAccountRate: percent(setup.callAccountRate),
    targetYieldMin: percent(setup.targetYieldMin),
    targetYieldMax: percent(setup.targetYieldMax),
    maxInstalmentToIncome: percent(setup.maxInstalmentToIncome),
    bankRentCountedPercent: percent(setup.bankRentCountedPercent),
    targetDscr: count(setup.targetDscr),
    targetReturn: change(setup.targetReturn),
    refinanceYear: whole(setup.refinanceYear, 1, MAX_YEARS),
    refinanceLtv: percent(setup.refinanceLtv),
    refinanceLtvMax: percent(setup.refinanceLtvMax),
    valuationFee: money(setup.valuationFee),
    vehiclePrice: money(setup.vehiclePrice),
    vehicleTermMonths: whole(setup.vehicleTermMonths, 1, MAX_TERM_MONTHS),
    loanAmount: money(setup.loanAmount),
    loanPrimeMargin: clamp(setup.loanPrimeMargin, -100, 100),
    loanTermMonths: whole(setup.loanTermMonths, 1, MAX_TERM_MONTHS),
    loanDepositPercent: percent(setup.loanDepositPercent),
    savingsMonthly: money(setup.savingsMonthly),
    savingsYears: whole(setup.savingsYears, 1, MAX_YEARS),
    sellingCommissionPercent: percent(setup.sellingCommissionPercent),
    raMonthlyContribution: money(setup.raMonthlyContribution),
    savingsRate: change(setup.savingsRate),
    inflationRate: change(setup.inflationRate),
    holdYears: whole(setup.holdYears, 1, MAX_YEARS),
    stressStepPercent: clamp(setup.stressStepPercent, 0, 100),
    stressSteps: whole(setup.stressSteps, 1, 10),
    properties: setup.properties.slice(0, MAX_PROPERTIES).map((property) => sanitiseProperty(property, fallbackStart)),
  };
}

const EXAMPLE: JsonObject = exampleFile;

function exampleProperty(): JsonObject {
  const list = EXAMPLE.properties;
  const first = Array.isArray(list) ? list[0] : undefined;
  return isJsonObject(first) ? first : {};
}

function validSetup(value: JsonValue): PropertySetup | null {
  return matchesShape<PropertySetup>(value, SETUP_SHAPE) ? sanitiseSetup(value) : null;
}

// The example figures, read from example-setup.json. The code holds no figures of its own.
export function exampleSetup(): PropertySetup {
  const parsed = validSetup(EXAMPLE);
  if (parsed) return parsed;
  const error: SetupError = { type: 'SetupError', message: 'example-setup.json does not match the setup fields.' };
  throw error;
}

// A setup saved before properties were a list kept its one property in its own fields.
function withProperties(value: JsonObject, saved: JsonObject): JsonObject {
  if (Array.isArray(saved.properties)) {
    return { ...value, properties: saved.properties.map((item) => (isJsonObject(item) ? { ...exampleProperty(), ...item } : item)) };
  }
  const legacy = Object.fromEntries(Object.keys(exampleProperty()).flatMap((key) => (saved[key] === undefined ? [] : [[key, saved[key] ?? null]])));
  return { ...value, properties: [{ ...exampleProperty(), ...legacy }] };
}

// Fields that a later version adds take their example value, so an older saved setup still opens.
export function parseSetup(value: unknown): PropertySetup | null {
  if (!isJsonObject(value)) return null;
  return validSetup(withProperties({ ...EXAMPLE, ...value }, value));
}

export function newProperty(id: string, name: string, start: YearMonth): PropertyProfile | null {
  const candidate: JsonValue = { ...exampleProperty(), id, name, status: 'considering', bondStart: formatMonth(start), rentStart: formatMonth(start) };
  return matchesShape<PropertyProfile>(candidate, PROPERTY_SHAPE) ? candidate : null;
}

function metaKey(base: string, userId: string): string {
  return `${base}:${userId || 'guest'}`;
}

// Figures saved on this device before the Finance modules needed a sign-in belong to the first person who signs in.
// The setup and the records move together, and only to someone with neither, so one person's records never land
// on another person's properties.
export async function adoptDeviceData(userId: string): Promise<void> {
  if (!userId) return;
  const bases = [SETUP_META, LEDGER_META];
  const mine = await Promise.all(bases.map((base) => getMeta(metaKey(base, userId))));
  if (mine.some((value) => value !== undefined)) return;
  const shared = await Promise.all(bases.map((base) => getMeta(metaKey(base, ''))));
  if (shared.every((value) => value === undefined)) return;
  for (const [index, base] of bases.entries()) {
    const value = shared[index];
    if (value === undefined) continue;
    await setMeta(metaKey(base, userId), value);
    await deleteMeta(metaKey(base, ''));
  }
}

export interface LoadedSetup {
  readonly setup: PropertySetup;
  readonly saved: boolean;
}

// The setup stays on this device: the meta store never syncs.
export async function loadSetup(userId: string): Promise<LoadedSetup> {
  const parsed = parseSetup(await getMeta(metaKey(SETUP_META, userId)));
  return parsed ? { setup: parsed, saved: true } : { setup: exampleSetup(), saved: false };
}

export async function saveSetup(userId: string, setup: PropertySetup): Promise<void> {
  await setMeta(metaKey(SETUP_META, userId), setup);
}

export const EMPTY_LEDGER: Ledger = { entries: [] };

// Entries saved before there were several properties belong to the first property.
export function parseLedger(value: unknown, firstPropertyId: string): Ledger | null {
  if (!isJsonObject(value) || !Array.isArray(value.entries)) return null;
  const upgraded: JsonValue = { entries: value.entries.map((entry) => (isJsonObject(entry) && entry.propertyId === undefined ? { ...entry, propertyId: firstPropertyId } : entry)) };
  if (!matchesShape<Ledger>(upgraded, LEDGER_SHAPE)) return null;
  const entries = upgraded.entries
    .filter((entry) => Number.isInteger(entry.month) && entry.month >= 0 && entry.month < 12 && Number.isInteger(entry.taxYear))
    .slice(0, MAX_LEDGER_ENTRIES)
    .map((entry) => ({ propertyId: entry.propertyId, taxYear: entry.taxYear, month: entry.month, item: entry.item, amount: clamp(entry.amount, -MAX_AMOUNT, MAX_AMOUNT) }));
  return { entries };
}

export async function loadLedger(userId: string, firstPropertyId: string): Promise<Ledger> {
  return parseLedger(await getMeta(metaKey(LEDGER_META, userId)), firstPropertyId) ?? EMPTY_LEDGER;
}

export async function saveLedger(userId: string, ledger: Ledger): Promise<void> {
  await setMeta(metaKey(LEDGER_META, userId), ledger);
}

export type LedgerCell = Omit<LedgerEntry, 'amount'>;

function sameCell(a: LedgerEntry, b: LedgerCell): boolean {
  return a.propertyId === b.propertyId && a.taxYear === b.taxYear && a.month === b.month && a.item === b.item;
}

// Records one amount, or removes it when the amount is null.
export function recordEntry(ledger: Ledger, cell: LedgerCell, amount: number | null): Ledger {
  const others = ledger.entries.filter((entry) => !sameCell(entry, cell));
  if (amount === null) return { entries: others };
  if (others.length >= MAX_LEDGER_ENTRIES) return ledger;
  return { entries: [...others, { ...cell, amount }] };
}

export function clearMonth(ledger: Ledger, propertyId: string, taxYear: number, monthOffset: number): Ledger {
  return { entries: ledger.entries.filter((entry) => entry.propertyId !== propertyId || entry.taxYear !== taxYear || entry.month !== monthOffset) };
}

export function dropProperty(ledger: Ledger, propertyId: string): Ledger {
  return { entries: ledger.entries.filter((entry) => entry.propertyId !== propertyId) };
}

export function formatRand(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const sign = rounded < 0 ? '-' : '';
  return `${sign}R${Math.abs(rounded).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}
