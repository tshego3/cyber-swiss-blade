// Plain-language meanings for the terms on the pages. Every "?" button shows one of these.
export const GLOSSARY = {
  bondInstalment: {
    term: 'Bond instalment',
    text: 'The fixed amount you pay the bank each month. It has two parts: bond interest and bond capital. Early in the bond most of it is interest; later most of it is capital.',
  },
  bondInterest: {
    term: 'Bond interest',
    text: 'The part of your bond payment that is the bank\u2019s charge for lending you the money. It does not lower what you owe. On a rental property, SARS lets you deduct it from the rent, so it lowers your tax. Your bank statement shows it.',
  },
  bondCapital: {
    term: 'Bond capital',
    text: 'The part of your bond payment that pays back the loan itself. It lowers what you owe the bank, so the part of the property you own grows (your equity). It is your own money, so it is not a tax deduction.',
  },
  bondBalance: {
    term: 'Bond owed',
    text: 'What you still owe the bank on the bond. It goes down by the bond capital you pay each month.',
  },
  bondCover: {
    term: 'Bond cover',
    text: 'Life insurance that pays off the bond if you die or become disabled. The bank often asks for it. It protects you, not the rental, so it is usually not a tax deduction.',
  },
  equity: {
    term: 'Equity',
    text: 'The part of the property that is yours: its value less what you still owe on the bond. A bank can lend against it, for example for the deposit on the next property.',
  },
  prime: {
    term: 'Prime rate',
    text: 'The base rate banks lend at: the Reserve Bank\u2019s repo rate plus a fixed margin. Banks quote a bond as prime less or plus a margin, so your bond rate moves when the repo rate moves.',
  },
  repo: {
    term: 'Repo rate',
    text: 'The rate the South African Reserve Bank sets. When it goes up or down, prime and your bond rate follow. The bank announces the new rate after each meeting.',
  },
  deposit: {
    term: 'Deposit',
    text: 'The part of the price you pay yourself. The bank lends you the rest as the bond. A new unit from a developer often needs no deposit.',
  },
  transferDuty: {
    term: 'Transfer duty',
    text: 'A tax SARS charges when a property changes owners. A new unit from a VAT-registered developer has VAT in the price instead, so you pay no transfer duty.',
  },
  levies: {
    term: 'Levies',
    text: 'The monthly fee to the body corporate of a complex. It pays for building insurance, security, gardens, and the common areas. It is a tax deduction.',
  },
  rates: {
    term: 'Rates and taxes',
    text: 'The monthly charge from the municipality, based on the value of the property. It is a tax deduction.',
  },
  agentFee: {
    term: 'Letting agent fee',
    text: 'What a letting agent charges to find a tenant, collect the rent, and look after the property, as a percentage of the rent plus VAT. It is a tax deduction.',
  },
  vacancy: {
    term: 'Empty months',
    text: 'Months without a tenant, for example between two leases. You get no rent, but you still pay the bond, levies, and rates.',
  },
  repairs: {
    term: 'Repairs',
    text: 'Fixing something that broke, such as a geyser or a tap. Repairs are a tax deduction. Improvements, such as a new kitchen, are not.',
  },
  improvements: {
    term: 'Improvements',
    text: 'Money spent to make the property better, such as a new kitchen or a built-in cupboard. It is not a tax deduction, but it lowers the capital gains tax when you sell. Keep the invoices.',
  },
  insurance: {
    term: 'Insurance',
    text: 'Insurance on what you own inside the unit, such as the appliances. The body corporate insures the building itself through the levies. It is a tax deduction.',
  },
  rent: {
    term: 'Rent received',
    text: 'The rent the tenant paid you that month. Leave a month at 0 if the property was empty.',
  },
  otherIncome: {
    term: 'Other income',
    text: 'Other money the property earned, for example part of a tenant\u2019s deposit you kept for damage. It is taxed like rent.',
  },
  otherDeductible: {
    term: 'Other deductible costs',
    text: 'Other costs of renting the property out, such as advertising, a placement fee, or a credit check on a tenant.',
  },
  cashFlow: {
    term: 'Cash flow',
    text: 'The money that comes in less all the money that goes out, including the whole bond payment. A negative cash flow means you pay the difference from your salary.',
  },
  rentalProfit: {
    term: 'Rental profit',
    text: 'The rent less the costs SARS allows. It is not the same as cash flow: bond interest counts, but bond capital and bond cover do not. SARS adds the profit to your salary and taxes the total. A loss lowers your tax.',
  },
  paye: {
    term: 'PAYE',
    text: 'Pay As You Earn: the income tax your employer takes from your salary each month and pays to SARS for you. It covers your salary only, not your rent.',
  },
  taxSavings: {
    term: 'Tax savings',
    text: 'Your employer does not take tax on your rent. Put this amount aside each month in a separate account, so the money is there when SARS asks for it.',
  },
  netEffect: {
    term: 'Net effect on your salary',
    text: 'What the properties cost or give you each month after the tax savings. A negative amount comes out of your take-home pay.',
  },
  marginalRate: {
    term: 'Marginal rate',
    text: 'The tax rate on your next rand of income. Extra rental profit is taxed at this rate, and a rental loss saves tax at this rate.',
  },
  provisional: {
    term: 'Provisional taxpayer',
    text: 'Someone who earns income without PAYE, such as rent, above a set amount. You must register with SARS and pay tax twice a year with an IRP6 instead of once after the year.',
  },
  irp6: {
    term: 'IRP6',
    text: 'The form a provisional taxpayer sends SARS twice a year, with an estimate of the year\u2019s income and a tax payment. The first is due halfway through the tax year, the second at its end.',
  },
  basicAmount: {
    term: 'Basic amount',
    text: 'The taxable income on your latest assessment from SARS (the ITA34). SARS uses it to test whether your IRP6 estimate was too low.',
  },
  itr12: {
    term: 'ITR12',
    text: 'Your yearly income tax return on SARS eFiling. You declare the rent and the costs of each property on it.',
  },
  ita34: {
    term: 'ITA34',
    text: 'The assessment SARS sends after you file your return. It shows the tax for the year and what you owe or get back.',
  },
  irp5: {
    term: 'IRP5',
    text: 'The certificate your employer gives you after the tax year. It shows your salary and the PAYE paid for the year.',
  },
  fringeBenefit: {
    term: 'Fringe benefit',
    text: 'Something your employer pays for you instead of in cash, such as medical aid or a pension contribution. SARS taxes it as part of your salary.',
  },
  companyContribution: {
    term: 'Taxable company contribution',
    text: 'Cover your employer pays for you, such as GAP cover, a funeral benefit, or group life. You do not get it in cash, but it is taxed. UIF, SDL, and the leave provision are not.',
  },
  payslipYtd: {
    term: 'Year to date',
    text: 'The totals on your payslip from March (the start of the tax year) up to this month. Payroll uses them to work out your PAYE, so entering them makes the app match your payslip.',
  },
  retirementDeduction: {
    term: 'Retirement deduction',
    text: 'Pension, provident, and retirement annuity contributions lower your taxable income, up to a limit. That is why paying into them saves tax.',
  },
  medicalCredit: {
    term: 'Medical tax credit',
    text: 'A fixed monthly amount off your tax when you or your employer pay medical aid. It grows with the number of people on the medical aid.',
  },
  uif: {
    term: 'UIF',
    text: 'The Unemployment Insurance Fund. Your employer takes 1% of your pay, up to a limit. It is not income tax.',
  },
  grossYield: {
    term: 'Gross yield',
    text: 'A year\u2019s rent as a percentage of the price. A quick way to compare properties: higher is better.',
  },
  dscr: {
    term: 'DSCR',
    text: 'Debt service coverage ratio: the rent divided by the bond payments. Above 1 the rent covers the bonds. Banks look for a margin above that before they lend more.',
  },
  irr: {
    term: 'Return a year (IRR)',
    text: 'The yearly return on the cash you put in, counting every year\u2019s cash after tax and the sale at the end. Compare it with what your money would earn elsewhere.',
  },
  npv: {
    term: 'Value today (NPV)',
    text: 'What all the future cash from the deal is worth today at your target return, less the cash you put in. Above zero, the deal beats your target.',
  },
  cgt: {
    term: 'Capital gains tax',
    text: 'Tax on the profit when you sell for more than you paid. Only part of the gain is added to your income, after a yearly amount that is tax-free.',
  },
  refinance: {
    term: 'Refinance',
    text: 'Asking the bank for a bigger bond on a property you own, against its higher value. The extra money can pay the deposit on another property.',
  },
  accessBond: {
    term: 'Access bond',
    text: 'A bond that lets you pay in extra and take it out again later. Extra money in it saves interest at the bond rate.',
  },
} as const satisfies Readonly<Record<string, { readonly term: string; readonly text: string }>>;

export type GlossaryKey = keyof typeof GLOSSARY;
