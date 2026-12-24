import type { BandKey, FlagKey, LedgerItem, NumberKey, PropertyFlagKey, PropertyMonthKey, PropertyNumberKey } from './types';

export interface NumberField {
  readonly key: NumberKey;
  readonly label: string;
  readonly hint?: string;
  readonly step?: number;
}

export interface FlagField {
  readonly flag: FlagKey;
  readonly label: string;
  readonly hint: string;
}

export type SetupSection = 'pay' | 'payslip' | 'rate' | 'properties';

export type FinanceScope = 'tax' | 'property' | 'calculators';

export interface FieldGroup {
  readonly scope: FinanceScope;
  readonly id?: SetupSection;
  readonly optional?: boolean;
  readonly title: string;
  readonly description: string;
  readonly basic?: boolean;
  readonly fields: readonly (NumberField | FlagField)[];
  readonly bands?: readonly { readonly key: BandKey; readonly label: string }[];
}

export function isFlag(item: NumberField | FlagField): item is FlagField {
  return 'flag' in item;
}

export type PropertyField =
  | { readonly pkey: PropertyNumberKey; readonly label: string; readonly hint?: string; readonly step?: number }
  | { readonly pflag: PropertyFlagKey; readonly label: string; readonly hint: string }
  | { readonly month: PropertyMonthKey; readonly label: string; readonly hint?: string };

// Every setup variable has a field here, except the list of properties. fields.test.ts checks that none is missing.
export const FIELD_GROUPS: readonly FieldGroup[] = [
  {
    id: 'pay',
    title: 'Your pay',
    description: 'From your latest payslip, monthly amounts. The hints name the lines on a Sage payslip. Leave a line at 0 if your payslip does not have it.',
    scope: 'tax',
    basic: true,
    fields: [
      { key: 'age', label: 'Your age', step: 1 },
      { key: 'monthlySalary', label: 'Basic salary', hint: 'Earnings: Basic Salary' },
      { key: 'otherMonthlyTaxable', label: 'Other taxable earnings', hint: 'Earnings such as an incentive, overtime, or an allowance' },
      { key: 'employerMedicalBenefit', label: 'Medical aid your employer pays', hint: 'Fringe Benefits: Medical Aid Benefit' },
      { key: 'employerRetirementBenefit', label: 'Pension your employer pays', hint: 'Fringe Benefits: Retire reform' },
      { key: 'pensionContribution', label: 'Your pension or provident fund', hint: 'Deductions: Pension Fund' },
      { key: 'medicalContribution', label: 'Your medical aid', hint: 'Deductions: your medical aid' },
      { key: 'medicalDependants', label: 'People on your medical aid, not counting you', step: 1 },
      { key: 'employerTaxableContributions', label: 'Other taxable company contributions', hint: 'Company Contributions such as GAP cover, a funeral benefit, or group life. Not UIF, SDL, Leave Provision, or the pension and medical aid above' },
      { key: 'otherNetDeductions', label: 'Deductions after tax', hint: 'Deductions such as an advance or a loan repayment. They lower your take-home pay only' },
    ],
  },
  {
    id: 'payslip',
    title: 'Your payslip so far this year',
    description: 'Optional, but it makes your PAYE match your payslip to the cent. Copy the Year To Date Totals from your latest payslip. Leave the months at 0 to skip this step.',
    scope: 'tax',
    basic: true,
    optional: true,
    fields: [
      { key: 'ytdTaxYear', label: 'Tax year of the payslip', hint: 'The year in which the tax year ends: March 2026 to February 2027 is 2027', step: 1 },
      { key: 'ytdMonths', label: 'Months paid so far (0 to 12)', hint: 'March is month 1, so a December payslip is month 10', step: 1 },
      { key: 'ytdRemuneration', label: 'Remuneration so far', hint: 'Taxable Earnings + Taxable Company Contributions + Fringe Benefits' },
      { key: 'ytdAnnualPayments', label: 'Bonuses so far', hint: 'A bonus or a 13th cheque included above. Payroll taxes it in the month paid. 0 if none' },
      { key: 'ytdRetirementDeductions', label: 'Tax-deductible deductions so far', hint: 'Tax Deductible Deductions' },
      { key: 'ytdTaxPaid', label: 'Tax paid so far', hint: 'Tax Paid' },
      { key: 'ytdThisMonthPaye', label: 'PAYE on this payslip', hint: 'Deductions: Pay as you Earn. The app checks its own figure against it' },
    ],
  },
  {
    id: 'rate',
    title: 'Interest rate',
    description: 'Your bond rate follows the repo rate. Update it when the Reserve Bank changes it.',
    scope: 'property',
    basic: true,
    fields: [
      { key: 'repoRate', label: 'Repo rate (%)', hint: 'Set by the South African Reserve Bank', step: 0.25 },
      { key: 'primeSpread', label: 'Prime is the repo rate plus (%)', hint: 'Banks keep this at 3.5', step: 0.25 },
    ],
  },
  {
    title: 'More about your tax',
    description: 'Medical costs, a disability, and interest you earn. Most people can leave these at 0.',
    scope: 'tax',
    fields: [
      { flag: 'hasDisability', label: 'You or a dependant has a disability', hint: 'Changes the additional medical tax credit' },
      { key: 'outOfPocketMedical', label: 'Annual medical costs the scheme did not pay' },
      { key: 'annualInterestEarned', label: 'Annual interest earned in South Africa', hint: 'Only the part above the exemption is taxed' },
    ],
  },
  {
    title: 'Growth',
    description: 'How rent, costs, and values change each year.',
    scope: 'property',
    fields: [
      { key: 'projectionYears', label: 'Years to project', step: 1 },
      { key: 'rentEscalation', label: 'Rent increase each year (%)', step: 0.5 },
      { key: 'costEscalation', label: 'Levy and rates increase each year (%)', step: 0.5 },
      { key: 'propertyGrowth', label: 'Property value growth each year (%)', step: 0.5 },
      { key: 'callAccountRate', label: 'Call account rate (%)', step: 0.25 },
      { key: 'inflationRate', label: 'Inflation (%)', step: 0.25 },
    ],
  },
  {
    title: 'Property decisions',
    description: 'Inputs for the tools on the Decisions tab.',
    scope: 'property',
    fields: [
      { key: 'holdYears', label: 'Years you plan to hold a property', step: 1 },
      { key: 'targetReturn', label: 'Return you want on your cash (%)', hint: 'Used to value a deal', step: 0.5 },
      { key: 'stressStepPercent', label: 'Rate rise per step (%)', step: 0.25 },
      { key: 'stressSteps', label: 'Number of rate rises to test', step: 1 },
      { key: 'refinanceYear', label: 'Refinance after (years from now)', step: 1 },
      { key: 'refinanceLtv', label: 'New bond as % of the value', step: 5 },
      { key: 'refinanceLtvMax', label: 'Highest % of the value a bank lends', step: 5 },
      { key: 'valuationFee', label: 'Bank valuation fee' },
      { key: 'sellingCommissionPercent', label: 'Estate agent commission on the sale (% before VAT)', step: 0.5 },
    ],
  },
  {
    title: 'Tax planning',
    description: 'Inputs for provisional tax and the retirement annuity.',
    scope: 'tax',
    fields: [
      { key: 'raMonthlyContribution', label: 'Retirement annuity contribution (monthly)' },
      { key: 'irp6EstimatePercent', label: 'Your IRP6 estimate as % of the expected taxable income', step: 5 },
      { key: 'irp6PaidPercent', label: 'Share of the IRP6 payments you pay on time (%)', hint: 'Paid by one month after the second due date', step: 5 },
      { key: 'lastAssessedTaxableIncome', label: 'Taxable income on your last assessment (ITA34)', hint: 'The basic amount for the IRP6 penalty test. 0 if you have none' },
      { key: 'lastAssessedTaxYear', label: 'Tax year of that assessment', hint: 'An older assessment raises the basic amount', step: 1 },
    ],
  },
  {
    title: 'Calculators',
    description: 'Inputs for the Finance calculators. You can also change them on each calculator.',
    scope: 'calculators',
    fields: [
      { key: 'loanAmount', label: 'Loan or bond amount' },
      { key: 'loanPrimeMargin', label: 'Loan rate compared with prime (%)', hint: '-0.5 means prime less 0.5%. 0 is prime', step: 0.25 },
      { key: 'loanTermMonths', label: 'Loan term (months)', step: 12 },
      { key: 'loanDepositPercent', label: 'Deposit on the next property (%)', step: 5 },
      { key: 'extraMonthlyPayment', label: 'Extra amount each month (loan, bond, or invest)' },
      { key: 'savingsMonthly', label: 'Amount you save each month' },
      { key: 'savingsYears', label: 'Years you save for', step: 1 },
      { key: 'savingsRate', label: 'Return on other investments (%)', hint: 'For example a unit trust or a tax-free savings account', step: 0.25 },
      { flag: 'investTaxFree', label: 'Invest in a tax-free savings account', hint: 'Clear it if the growth on other investments is taxed' },
      { key: 'vehiclePrice', label: 'Vehicle price' },
      { key: 'vehicleTermMonths', label: 'Vehicle term (months)', step: 12 },
      { key: 'vehicleMargin', label: 'Vehicle finance rate above prime (%)', step: 0.25 },
    ],
  },
  {
    title: 'Rent rules',
    description: 'Agent fees and the tenant deposit, in months of rent.',
    scope: 'property',
    fields: [
      { key: 'placementFeeMonths', label: 'Agent placement fee (months of rent)', step: 0.5 },
      { key: 'renewalFeeMonths', label: 'Agent lease renewal fee (months of rent)', step: 0.5 },
      { key: 'leaseDepositMonths', label: 'Tenant deposit (months of rent)', step: 0.5 },
      { key: 'leaseDepositMaxMonths', label: 'Common maximum tenant deposit (months of rent)', step: 0.5 },
    ],
  },
  {
    title: 'Targets',
    description: 'The figures that your plan is compared with.',
    scope: 'property',
    fields: [
      { key: 'targetYieldMin', label: 'Lowest gross yield to look for (%)', step: 0.5 },
      { key: 'targetYieldMax', label: 'Highest realistic gross yield (%)', hint: 'Above it, confirm the market rent', step: 0.5 },
      { key: 'maxInstalmentToIncome', label: 'Bank limit: instalment as % of gross salary', step: 1 },
      { key: 'bankRentCountedPercent', label: 'Share of your rent the bank counts as income (%)', hint: 'Ask your bank. Some count part of the rent from a signed lease', step: 5 },
      { key: 'targetDscr', label: 'Bank target: debt service coverage ratio', step: 0.05 },
    ],
  },
  {
    title: 'SARS tables and rules',
    description: 'Change these only when SARS publishes new figures. Base amounts and tax thresholds are calculated.',
    scope: 'tax',
    fields: [
      { key: 'taxYear', label: 'Tax year (the year in which it ends)', step: 1 },
      { key: 'taxYearStartMonth', label: 'First month of the tax year (1 to 12)', step: 1 },
      { key: 'primaryRebate', label: 'Primary rebate' },
      { key: 'secondaryRebate', label: 'Secondary rebate' },
      { key: 'secondaryRebateAge', label: 'Age for the secondary rebate', hint: 'Also the age for the higher interest exemption and the senior medical credit', step: 1 },
      { key: 'tertiaryRebate', label: 'Tertiary rebate' },
      { key: 'tertiaryRebateAge', label: 'Age for the tertiary rebate', step: 1 },
      { key: 'medicalCreditMain', label: 'Medical tax credit: you (monthly)' },
      { key: 'medicalCreditFirst', label: 'Medical tax credit: first dependant (monthly)' },
      { key: 'medicalCreditOther', label: 'Medical tax credit: each other dependant (monthly)' },
      { key: 'additionalMedicalMultiple', label: 'Additional medical credit: multiple of the credits', step: 1 },
      { key: 'additionalMedicalIncomePercent', label: 'Additional medical credit: % of taxable income', step: 0.5 },
      { key: 'additionalMedicalRate', label: 'Additional medical credit: rate (%)', step: 1 },
      { key: 'additionalMedicalSeniorMultiple', label: 'Senior or disability: multiple of the credits', step: 1 },
      { key: 'additionalMedicalSeniorRate', label: 'Senior or disability: rate (%)', step: 0.1 },
      { key: 'retirementPercentCap', label: 'Retirement deduction limit (%)', step: 0.5 },
      { key: 'retirementRandCap', label: 'Retirement deduction maximum (annual)' },
      { key: 'interestExemption', label: 'Interest exemption' },
      { key: 'interestExemptionSenior', label: 'Interest exemption from the secondary rebate age' },
      { key: 'provisionalThreshold', label: 'Provisional tax test amount' },
      { key: 'provisionalPenaltyRate', label: 'IRP6 underestimation penalty (%)', step: 1 },
      { key: 'provisionalLowerPercent', label: 'IRP6 safe estimate up to the income limit (% of actual)', step: 1 },
      { key: 'provisionalUpperPercent', label: 'IRP6 safe estimate above the income limit (% of actual)', step: 1 },
      { key: 'provisionalIncomeLimit', label: 'IRP6 income limit', hint: 'R1,000,000 until the Tax Administration Laws Amendment Act 2026 is in force; then R1,800,000' },
      { flag: 'irp6PaymentRule', label: 'Test what you paid, not only what you estimated', hint: 'The 2026 amendment: the estimate counts only up to the tax paid by one month after the second due date. Clear it for the old rule.' },
      { key: 'basicAmountUpliftPercent', label: 'IRP6 basic amount increase a year for an old assessment (%)', step: 1 },
      { key: 'latePaymentPenaltyPercent', label: 'Late payment penalty (%)', step: 1 },
      { key: 'cgtInclusionRate', label: 'Capital gains inclusion rate (%)', step: 1 },
      { key: 'cgtAnnualExclusion', label: 'Capital gains annual exclusion' },
      { key: 'firstIrp6Month', label: 'First IRP6 due: month (1 to 12)', hint: 'The last day of this month', step: 1 },
      { key: 'voluntaryPaymentMonth', label: 'Voluntary third payment: month (1 to 12)', hint: 'The last day of this month, after the tax year', step: 1 },
      { key: 'uifPercent', label: 'UIF (%)', step: 0.5 },
      { key: 'uifCeiling', label: 'UIF monthly ceiling' },
      { key: 'vatPercent', label: 'VAT (%)', step: 0.5 },
    ],
    bands: [
      { key: 'incomeBands', label: 'Income tax bands' },
      { key: 'transferDutyBands', label: 'Transfer duty bands' },
    ],
  },
];

// What a beginner knows about a property. The rest keep their defaults unless you change them.
export const PROPERTY_BASIC: readonly PropertyField[] = [
      { pkey: 'sellingPrice', label: 'Price' },
      { pflag: 'sellerVatRegistered', label: 'New unit from a developer', hint: 'The price includes VAT, so there is no transfer duty. Clear it for a second-hand property.' },
      { pkey: 'depositPercent', label: 'Deposit (% of the price)', hint: '0 if the bank lends the full price', step: 0.5 },
      { pkey: 'primeMargin', label: 'Bond rate compared with prime (%)', hint: 'From your bank: -0.5 means prime less 0.5%. 0 is prime', step: 0.25 },
      { month: 'bondStart', label: 'Transfer and first bond payment', hint: 'Your costs and the bond start this month' },
      { month: 'rentStart', label: 'First month of rent' },
      { pkey: 'monthlyRent', label: 'Rent per month' },
      { pkey: 'agentFeePercent', label: 'Letting agent fee (% of the rent)', hint: '0 if you manage the property yourself', step: 0.5 },
      { pkey: 'levies', label: 'Levies per month' },
      { pkey: 'rates', label: 'Rates and taxes per month' },
];

export const PROPERTY_ADVANCED: readonly PropertyField[] = [
      { pkey: 'incentivePercent', label: 'Developer incentive (%)', step: 0.5 },
      { pkey: 'reservationFee', label: 'Reservation fee' },
      { pflag: 'developerPaysFees', label: 'The developer pays the attorney and Deeds Office fees', hint: 'The fees below become a saving' },
      { pkey: 'attorneyFees', label: 'Transfer attorney fees' },
      { pkey: 'bondRegistrationFees', label: 'Bond registration fees' },
      { pkey: 'deedsFees', label: 'Deeds Office fees' },
      { pkey: 'otherFees', label: 'Other costs (FICA, postage)' },
      { pkey: 'bondTermMonths', label: 'Term (months)', step: 12 },
      { pkey: 'vacancyMonths', label: 'Empty months a year to expect', hint: 'Lowers the expected rent', step: 0.5 },
      { pkey: 'contentsInsurance', label: 'Contents insurance (deductible)' },
      { pkey: 'bondCover', label: 'Bond cover (cash cost only, not deducted)' },
      { pkey: 'annualRepairs', label: 'Annual repairs (not improvements)' },
      { pkey: 'annualOtherDeductible', label: 'Annual other deductible costs', hint: 'Advertising, a placement fee' },
      { pkey: 'improvementsCost', label: 'Improvements so far (capital cost)', hint: 'Not deductible. Increases the base cost when you sell' },
];

export const LEDGER_LABELS: Readonly<Record<LedgerItem, string>> = {
  rent: 'Rent received',
  otherIncome: 'Other income',
  agentFees: 'Agent fees',
  levies: 'Levies',
  rates: 'Rates and taxes',
  insurance: 'Insurance',
  bondInterest: 'Bond interest',
  repairs: 'Repairs',
  otherDeductible: 'Other deductible',
  bondCapital: 'Bond capital',
  bondCover: 'Bond cover',
  improvements: 'Improvements',
};

export function fieldFor(key: NumberKey | FlagKey): NumberField | FlagField | undefined {
  for (const group of FIELD_GROUPS) {
    const found = group.fields.find((item) => (isFlag(item) ? item.flag : item.key) === key);
    if (found) return found;
  }
  return undefined;
}

export function propertyFieldFor(key: string): PropertyField | undefined {
  return [...PROPERTY_BASIC, ...PROPERTY_ADVANCED].find((item) => ('pkey' in item ? item.pkey : 'pflag' in item ? item.pflag : item.month) === key);
}
