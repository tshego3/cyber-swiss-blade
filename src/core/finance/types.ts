import type { ShapeOf } from '../shape';

// A band starts at "from" (rand) and taxes the amount above it at "rate" percent. The base tax of each band is calculated.
export type TaxBand = {
  readonly from: number;
  readonly rate: number;
};

const BAND_SHAPE: ShapeOf<TaxBand> = { from: 'number', rate: 'number' };

export const PROPERTY_STATUSES = ['owned', 'considering'] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

// One property. Months are 'YYYY-MM'. The bond rate is prime plus primeMargin (negative for prime less).
export type PropertyProfile = {
  readonly id: string;
  readonly name: string;
  readonly status: PropertyStatus;
  readonly sellingPrice: number;
  readonly incentivePercent: number;
  readonly sellerVatRegistered: boolean;
  readonly depositPercent: number;
  readonly reservationFee: number;
  readonly developerPaysFees: boolean;
  readonly attorneyFees: number;
  readonly bondRegistrationFees: number;
  readonly deedsFees: number;
  readonly otherFees: number;
  readonly primeMargin: number;
  readonly bondTermMonths: number;
  readonly bondStart: string;
  readonly rentStart: string;
  readonly monthlyRent: number;
  readonly vacancyMonths: number;
  readonly agentFeePercent: number;
  readonly levies: number;
  readonly rates: number;
  readonly contentsInsurance: number;
  readonly bondCover: number;
  readonly annualRepairs: number;
  readonly annualOtherDeductible: number;
  readonly improvementsCost: number;
};

export const PROPERTY_SHAPE: ShapeOf<PropertyProfile> = {
  id: 'string',
  name: 'string',
  status: PROPERTY_STATUSES,
  sellingPrice: 'number',
  incentivePercent: 'number',
  sellerVatRegistered: 'boolean',
  depositPercent: 'number',
  reservationFee: 'number',
  developerPaysFees: 'boolean',
  attorneyFees: 'number',
  bondRegistrationFees: 'number',
  deedsFees: 'number',
  otherFees: 'number',
  primeMargin: 'number',
  bondTermMonths: 'number',
  bondStart: 'string',
  rentStart: 'string',
  monthlyRent: 'number',
  vacancyMonths: 'number',
  agentFeePercent: 'number',
  levies: 'number',
  rates: 'number',
  contentsInsurance: 'number',
  bondCover: 'number',
  annualRepairs: 'number',
  annualOtherDeductible: 'number',
  improvementsCost: 'number',
};

// You, the SARS rules, and the assumptions. The example values are in example-setup.json.
export type PropertySetup = {
  readonly taxYear: number;
  readonly taxYearStartMonth: number;
  readonly incomeBands: readonly TaxBand[];
  readonly primaryRebate: number;
  readonly secondaryRebate: number;
  readonly tertiaryRebate: number;
  readonly secondaryRebateAge: number;
  readonly tertiaryRebateAge: number;
  readonly medicalCreditMain: number;
  readonly medicalCreditFirst: number;
  readonly medicalCreditOther: number;
  readonly additionalMedicalMultiple: number;
  readonly additionalMedicalRate: number;
  readonly additionalMedicalIncomePercent: number;
  readonly additionalMedicalSeniorMultiple: number;
  readonly additionalMedicalSeniorRate: number;
  readonly retirementPercentCap: number;
  readonly retirementRandCap: number;
  readonly interestExemption: number;
  readonly interestExemptionSenior: number;
  readonly provisionalThreshold: number;
  readonly provisionalPenaltyRate: number;
  readonly provisionalLowerPercent: number;
  readonly provisionalUpperPercent: number;
  readonly provisionalIncomeLimit: number;
  readonly lastAssessedTaxableIncome: number;
  readonly lastAssessedTaxYear: number;
  readonly basicAmountUpliftPercent: number;
  readonly irp6EstimatePercent: number;
  readonly irp6PaidPercent: number;
  readonly latePaymentPenaltyPercent: number;
  readonly irp6PaymentRule: boolean;
  readonly cgtInclusionRate: number;
  readonly cgtAnnualExclusion: number;
  readonly firstIrp6Month: number;
  readonly voluntaryPaymentMonth: number;
  readonly uifPercent: number;
  readonly uifCeiling: number;
  readonly vatPercent: number;
  readonly transferDutyBands: readonly TaxBand[];
  readonly age: number;
  readonly medicalDependants: number;
  readonly hasDisability: boolean;
  readonly outOfPocketMedical: number;
  readonly monthlySalary: number;
  readonly otherMonthlyTaxable: number;
  readonly pensionContribution: number;
  readonly medicalContribution: number;
  readonly employerMedicalBenefit: number;
  readonly employerRetirementBenefit: number;
  readonly employerTaxableContributions: number;
  readonly otherNetDeductions: number;
  readonly ytdTaxYear: number;
  readonly ytdMonths: number;
  readonly ytdRemuneration: number;
  readonly ytdAnnualPayments: number;
  readonly ytdRetirementDeductions: number;
  readonly ytdTaxPaid: number;
  readonly ytdThisMonthPaye: number;
  readonly annualInterestEarned: number;
  readonly repoRate: number;
  readonly primeSpread: number;
  readonly vehicleMargin: number;
  readonly extraMonthlyPayment: number;
  readonly placementFeeMonths: number;
  readonly renewalFeeMonths: number;
  readonly leaseDepositMonths: number;
  readonly leaseDepositMaxMonths: number;
  readonly projectionYears: number;
  readonly rentEscalation: number;
  readonly costEscalation: number;
  readonly propertyGrowth: number;
  readonly callAccountRate: number;
  readonly targetYieldMin: number;
  readonly targetYieldMax: number;
  readonly maxInstalmentToIncome: number;
  readonly bankRentCountedPercent: number;
  readonly targetDscr: number;
  readonly targetReturn: number;
  readonly refinanceYear: number;
  readonly refinanceLtv: number;
  readonly refinanceLtvMax: number;
  readonly valuationFee: number;
  readonly vehiclePrice: number;
  readonly vehicleTermMonths: number;
  readonly loanAmount: number;
  readonly loanPrimeMargin: number;
  readonly loanTermMonths: number;
  readonly loanDepositPercent: number;
  readonly savingsMonthly: number;
  readonly savingsYears: number;
  readonly sellingCommissionPercent: number;
  readonly raMonthlyContribution: number;
  readonly savingsRate: number;
  readonly inflationRate: number;
  readonly holdYears: number;
  readonly investTaxFree: boolean;
  readonly stressStepPercent: number;
  readonly stressSteps: number;
  readonly properties: readonly PropertyProfile[];
};

export const SETUP_SHAPE: ShapeOf<PropertySetup> = {
  taxYear: 'number',
  taxYearStartMonth: 'number',
  incomeBands: [BAND_SHAPE],
  primaryRebate: 'number',
  secondaryRebate: 'number',
  tertiaryRebate: 'number',
  secondaryRebateAge: 'number',
  tertiaryRebateAge: 'number',
  medicalCreditMain: 'number',
  medicalCreditFirst: 'number',
  medicalCreditOther: 'number',
  additionalMedicalMultiple: 'number',
  additionalMedicalRate: 'number',
  additionalMedicalIncomePercent: 'number',
  additionalMedicalSeniorMultiple: 'number',
  additionalMedicalSeniorRate: 'number',
  retirementPercentCap: 'number',
  retirementRandCap: 'number',
  interestExemption: 'number',
  interestExemptionSenior: 'number',
  provisionalThreshold: 'number',
  provisionalPenaltyRate: 'number',
  provisionalLowerPercent: 'number',
  provisionalUpperPercent: 'number',
  provisionalIncomeLimit: 'number',
  lastAssessedTaxableIncome: 'number',
  lastAssessedTaxYear: 'number',
  basicAmountUpliftPercent: 'number',
  irp6EstimatePercent: 'number',
  irp6PaidPercent: 'number',
  latePaymentPenaltyPercent: 'number',
  irp6PaymentRule: 'boolean',
  cgtInclusionRate: 'number',
  cgtAnnualExclusion: 'number',
  firstIrp6Month: 'number',
  voluntaryPaymentMonth: 'number',
  uifPercent: 'number',
  uifCeiling: 'number',
  vatPercent: 'number',
  transferDutyBands: [BAND_SHAPE],
  age: 'number',
  medicalDependants: 'number',
  hasDisability: 'boolean',
  outOfPocketMedical: 'number',
  monthlySalary: 'number',
  otherMonthlyTaxable: 'number',
  pensionContribution: 'number',
  medicalContribution: 'number',
  employerMedicalBenefit: 'number',
  employerRetirementBenefit: 'number',
  employerTaxableContributions: 'number',
  otherNetDeductions: 'number',
  ytdTaxYear: 'number',
  ytdMonths: 'number',
  ytdRemuneration: 'number',
  ytdAnnualPayments: 'number',
  ytdRetirementDeductions: 'number',
  ytdTaxPaid: 'number',
  ytdThisMonthPaye: 'number',
  annualInterestEarned: 'number',
  repoRate: 'number',
  primeSpread: 'number',
  vehicleMargin: 'number',
  extraMonthlyPayment: 'number',
  placementFeeMonths: 'number',
  renewalFeeMonths: 'number',
  leaseDepositMonths: 'number',
  leaseDepositMaxMonths: 'number',
  projectionYears: 'number',
  rentEscalation: 'number',
  costEscalation: 'number',
  propertyGrowth: 'number',
  callAccountRate: 'number',
  targetYieldMin: 'number',
  targetYieldMax: 'number',
  maxInstalmentToIncome: 'number',
  bankRentCountedPercent: 'number',
  targetDscr: 'number',
  targetReturn: 'number',
  refinanceYear: 'number',
  refinanceLtv: 'number',
  refinanceLtvMax: 'number',
  valuationFee: 'number',
  vehiclePrice: 'number',
  vehicleTermMonths: 'number',
  loanAmount: 'number',
  loanPrimeMargin: 'number',
  loanTermMonths: 'number',
  loanDepositPercent: 'number',
  savingsMonthly: 'number',
  savingsYears: 'number',
  sellingCommissionPercent: 'number',
  raMonthlyContribution: 'number',
  savingsRate: 'number',
  inflationRate: 'number',
  holdYears: 'number',
  investTaxFree: 'boolean',
  stressStepPercent: 'number',
  stressSteps: 'number',
  properties: [PROPERTY_SHAPE],
};

type KeysOf<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];
export type NumberKey = KeysOf<PropertySetup, number>;
export type FlagKey = KeysOf<PropertySetup, boolean>;
export type BandKey = 'incomeBands' | 'transferDutyBands';
export type PropertyNumberKey = KeysOf<PropertyProfile, number>;
export type PropertyFlagKey = KeysOf<PropertyProfile, boolean>;
export type PropertyMonthKey = 'bondStart' | 'rentStart';

// Income and expenses. Each entry is one recorded amount for one month of one tax year of one property.
export const LEDGER_ITEMS = ['rent', 'otherIncome', 'agentFees', 'levies', 'rates', 'insurance', 'bondInterest', 'repairs', 'otherDeductible', 'bondCapital', 'bondCover', 'improvements'] as const;
export type LedgerItem = (typeof LEDGER_ITEMS)[number];

export type LedgerEntry = {
  readonly propertyId: string;
  readonly taxYear: number;
  readonly month: number;
  readonly item: LedgerItem;
  readonly amount: number;
};

export type Ledger = {
  readonly entries: readonly LedgerEntry[];
};

export const LEDGER_SHAPE: ShapeOf<Ledger> = {
  entries: [{ propertyId: 'string', taxYear: 'number', month: 'number', item: LEDGER_ITEMS, amount: 'number' }],
};
