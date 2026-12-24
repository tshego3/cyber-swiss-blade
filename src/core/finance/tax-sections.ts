import { el, type Child } from '../dom';
import { button, downloadBlob } from '../ui';
import { bandRows, isSeniorOrDisabled, monthlyTax, round2, taxYearDates, threshold, type MonthFigures, type MonthlyTax, type Payslip, type PortfolioYear, type TaxYear } from './calc';
import type { FinanceContext } from './context';
import { formatPercent, formatRand } from './data';
import { collapsible, dataTable, ledger, link, money, notice, picker, section, stats, text, yearChoices } from './parts';
import type { Ledger, LedgerItem, PropertySetup } from './types';

const SCHEDULE_ROWS: readonly { readonly label: string; readonly items: readonly LedgerItem[]; readonly sign: number }[] = [
  { label: 'Rental income', items: ['rent', 'otherIncome'], sign: 1 },
  { label: 'Bond interest', items: ['bondInterest'], sign: -1 },
  { label: 'Levies', items: ['levies'], sign: -1 },
  { label: 'Rates and taxes', items: ['rates'], sign: -1 },
  { label: 'Letting agent fees', items: ['agentFees'], sign: -1 },
  { label: 'Insurance', items: ['insurance'], sign: -1 },
  { label: 'Repairs and maintenance', items: ['repairs'], sign: -1 },
  { label: 'Other rental expenses', items: ['otherDeductible'], sign: -1 },
];

function scheduleAmount(totals: MonthFigures, items: readonly LedgerItem[], sign: number): number {
  return round2(sign * items.reduce((sum, item) => sum + totals[item], 0));
}

// The rental part of the ITR12: one column for each property, as the return asks for each one.
function rentalSchedule(portfolio: PortfolioYear): { readonly table: HTMLElement; readonly csv: string } {
  const names = portfolio.rentals.map((rental) => rental.property.name);
  const rows = [
    ...SCHEDULE_ROWS.map((row) => [row.label, ...portfolio.rentals.map((rental) => scheduleAmount(rental.totals, row.items, row.sign)), scheduleAmount(portfolio.totals, row.items, row.sign)]),
    ['Rental profit or loss', ...portfolio.rentals.map((rental) => rental.profit), portfolio.profit],
  ] as const;
  const table = dataTable(
    'Rental schedule',
    [{ label: 'Item' }, ...names.map((name) => ({ label: name, numeric: true })), { label: 'Total', numeric: true }],
    rows.map(([label, ...amounts]) => [String(label), ...amounts.map((amount) => formatRand(Number(amount)))]),
  );
  const csv = [['Item', ...names, 'Total'], ...rows.map(([label, ...amounts]) => [String(label), ...amounts.map((amount) => Number(amount).toFixed(2))])]
    .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(','))
    .join('\n');
  return { table, csv };
}

// The sections of the tax pages, shared by Personal tax and Property investment.

export function yearRow(context: FinanceContext, end: number, route: string): HTMLElement {
  return el('div', { class: 'prop-picker' }, [
    picker('Tax year', yearChoices(context.years, context.current), String(end), (value) => context.navigate(`${route}/${value}`), 'Later years use the same SARS tables and your salary, with the rent and cost increases.'),
  ]);
}

export function taxStats(setup: PropertySetup, year: TaxYear): HTMLElement {
  const dates = taxYearDates(setup, year.taxYear);
  const owes = year.balance >= 0;
  return section(`Your tax for the ${year.taxYear} tax year`, `${dates.start} to ${dates.end}.`, [
    stats([
      { label: 'Monthly PAYE', value: formatRand(year.slip.monthlyPaye) },
      { label: 'Take-home pay', value: formatRand(year.slip.netPay) },
      { label: 'Rental profit', value: formatRand(year.portfolio.profit), tone: year.portfolio.profit >= 0 ? undefined : 'info' },
      { label: owes ? 'Balance you owe SARS' : 'Refund from SARS', value: formatRand(Math.abs(year.balance)), tone: owes ? 'warn' : 'ok' },
      { label: 'Monthly tax savings', value: formatRand(round2(year.monthlySavings)) },
      { label: 'Marginal rate', value: formatPercent(year.assessment.marginal, 0) },
      { label: 'Provisional taxpayer', value: year.provisional ? 'Yes' : 'No', tone: year.provisional ? 'warn' : 'ok' },
    ]),
  ]);
}

export function payeSections(setup: PropertySetup, slip: Payslip): Child[] {
  const credits = slip.medicalCreditMonthly * 12;
  return [
    section('PAYE on your salary', 'Six steps. PAYE covers only your salary. Your employer does not know about your rent.', [
      ledger('PAYE', [
        slip.ytdMonths > 0
          ? money(`1. Annual remuneration: ${slip.ytdMonths} months so far + ${12 - slip.ytdMonths} x ${formatRand(slip.monthlyRemuneration)}`, slip.remuneration)
          : money(`1. Annual remuneration: ${formatRand(slip.monthlyRemuneration)} x 12 (cash pay, fringe benefits, taxable company contributions)`, slip.remuneration),
        money('2. Retirement contributions, yours and your employer\u2019s', slip.contributions, 'sub'),
        money(`   Limit: ${formatPercent(setup.retirementPercentCap, 1)} of remuneration, at most ${formatRand(setup.retirementRandCap)}`, slip.retirementCap, 'sub'),
        money('   Retirement deduction (the lower amount)', -slip.retirementDeduction),
        money('3. Taxable income from salary', slip.taxable, 'total'),
        money('4. Tax on the taxable income', slip.tax),
        money(setup.age >= setup.secondaryRebateAge ? 'Rebates for your age' : 'Primary rebate', -slip.rebate),
        money(`Medical tax credit (${formatRand(slip.medicalCreditMonthly)} x 12)`, -credits),
        money('5. PAYE for the year', slip.annualPaye, 'total'),
        slip.ytdMonths > 0 ? money(`   Tax paid in the first ${slip.ytdMonths} months`, slip.ytdTaxPaid, 'sub') : null,
        money(slip.ytdMonths > 0 && slip.ytdMonths < 12 ? '6. PAYE next month' : '6. Monthly PAYE', slip.monthlyPaye, 'total'),
      ].filter((line) => line !== null)),
      slip.contributions > slip.retirementDeduction
        ? notice('info', `Your retirement contributions are ${formatRand(slip.contributions - slip.retirementDeduction)} above the limit. SARS carries the excess forward to the next tax year.`)
        : null,
    ]),
    section('Take-home pay', 'What reaches your bank account each month.', [
      ledger('Take-home pay', [
        money('Cash salary and other taxable pay', slip.cash),
        money('Less: PAYE', -slip.monthlyPaye),
        money(`Less: UIF (${formatPercent(setup.uifPercent, 0)} up to ${formatRand(setup.uifCeiling)})`, -slip.uif),
        money('Less: pension', -setup.pensionContribution),
        money('Less: medical aid', -setup.medicalContribution),
        setup.otherNetDeductions > 0 ? money('Less: deductions after tax', -setup.otherNetDeductions) : null,
        money('Take-home pay', slip.netPay, 'total'),
      ].filter((line) => line !== null)),
    ]),
    section('Check against your payslip', slip.ytdMonths > 0 ? 'The app works PAYE out the way payroll does, from your earnings so far this year.' : 'Enter your payslip year to date in Setup to compare the app with your payslip.', [
      slip.ytdMonths > 0
        ? ledger('Check against your payslip', [
            money(`Tax due to date (${slip.ytdMonths} months)`, slip.ytdTaxDue),
            money('Tax Paid on your payslip', slip.ytdTaxPaid),
            money('Difference', slip.ytdTaxDue - slip.ytdTaxPaid, 'sub'),
            slip.payslipPaye > 0 ? money('PAYE this month, as calculated', slip.thisMonthPaye) : null,
            slip.payslipPaye > 0 ? money('Pay as you Earn on your payslip', slip.payslipPaye) : null,
            slip.payslipPaye > 0 ? money('Difference', slip.thisMonthPaye - slip.payslipPaye, 'sub') : null,
            ...slip.projected.map((paye, index) => money(`PAYE in month ${slip.ytdMonths + index + 1}`, paye, 'sub')),
          ].filter((line) => line !== null))
        : el('p', {}, [link('Enter your payslip so far this year', '#/tax/setup/payslip')]),
      slip.ytdMonths > 0 && Math.abs(slip.ytdTaxDue - slip.ytdTaxPaid) > 1
        ? notice('warn', 'The tax due to date differs from your payslip by more than R1. Check the year-to-date figures in Setup, and the taxable company contributions.')
        : null,
      notice('info', 'Each month payroll turns your earnings to date into an annual figure; the tax due to date less the tax already paid is that month\u2019s PAYE. A bonus is taxed in full in the month it is paid. Use the IRP5 figure on your return.'),
    ]),
  ];
}

export function rentalScheduleSection(portfolio: PortfolioYear, end: number): HTMLElement {
  const schedule = rentalSchedule(portfolio);
  return section('Rental income for your tax return', portfolio.recordedMonths > 0 ? `${portfolio.recordedMonths} property months come from Income & expenses; the others are estimates. Use the bank\u2019s interest certificates on your return.` : 'All months are estimates. Record your statements in Income & expenses to replace them.', [
    schedule.table,
    el('div', { class: 'row' }, [button({ label: 'Download the schedule (CSV)', icon: 'download', onClick: () => downloadBlob(new Blob([schedule.csv], { type: 'text/csv' }), `rental-schedule-${end}.csv`) })]),
    notice('info', 'On the ITR12, declare each property on its own. Do not claim the capital part of the bond, bond cover (usually), improvements, or transfer and bond registration fees.'),
  ]);
}

export function annualTaxSection(year: TaxYear): HTMLElement {
  const { slip, portfolio: rental, assessment } = year;
  const savings = round2(year.monthlySavings);
  const owes = year.balance >= 0;
  const cashFromSalary = round2(rental.cashMonth - savings);
  return section('Your tax for the year', 'SARS adds your rental profit (or takes off a rental loss) and your taxable interest to your salary, and works the tax out again on the total.', [
    ledger('Annual tax', [
      money('Taxable income from salary', slip.taxable),
      money(rental.profit >= 0 ? 'Rental profit' : 'Rental loss', rental.profit),
      money('Taxable interest (above the exemption)', year.interest),
      assessment.retirementDeduction !== slip.retirementDeduction ? money('Retirement deduction on assessment changes by', slip.retirementDeduction - assessment.retirementDeduction, 'sub') : null,
      money('Total taxable income', assessment.taxable, 'total'),
      money(`Tax on the total (marginal rate ${formatPercent(assessment.marginal, 0)})`, assessment.tax),
      money('Less: rebates', -assessment.rebate),
      money('Less: medical tax credit', -assessment.medicalCredit),
      money('Less: additional medical tax credit', -assessment.additionalMedicalCredit),
      money('Total tax for the year', assessment.total, 'total'),
      money('Less: PAYE already paid (IRP5)', -slip.annualPaye),
      money(owes ? 'Balance you owe SARS' : 'Refund from SARS', Math.abs(year.balance), 'total'),
      money('Monthly tax savings (balance / 12)', savings, 'total'),
    ].filter((line) => line !== null)),
    rental.rentals.length > 0
      ? ledger('Monthly total', [
          money('PAYE (your employer deducts it)', slip.monthlyPaye),
          money('Tax on rental profit (you save it)', savings),
          money('Total income tax / month', slip.monthlyPaye + savings, 'total'),
          money('Property cash flow / month', rental.cashMonth),
          money('Less: tax savings', -savings),
          money('Net effect on your salary / month', cashFromSalary, 'total'),
          money('Money left for living costs', slip.netPay + cashFromSalary, 'sub'),
        ])
      : null,
    year.ringFenceRisk ? notice('bad', 'Your income is in the top band and the rental has a loss. SARS can ring-fence the loss. Ask a registered tax practitioner.') : null,
  ]);
}

export function medicalSection(setup: PropertySetup, year: TaxYear): HTMLElement {
  const credits = year.slip.medicalCreditMonthly * 12;
  const contributions = (setup.medicalContribution + setup.employerMedicalBenefit) * 12;
  const { assessment } = year;
  return collapsible('Additional medical tax credit check', 'SARS works it out only on assessment.', [
    ledger(
      'Additional medical credit',
      isSeniorOrDisabled(setup)
        ? [
            money('Medical scheme contributions', contributions),
            money(`Less: ${setup.additionalMedicalSeniorMultiple} x medical tax credits`, -setup.additionalMedicalSeniorMultiple * credits),
            money('Plus: costs the scheme did not pay', setup.outOfPocketMedical),
            money(`Credit: ${formatPercent(setup.additionalMedicalSeniorRate, 1)} of the qualifying amount`, assessment.additionalMedicalCredit, 'total'),
          ]
        : [
            money('Medical scheme contributions', contributions),
            money(`Less: ${setup.additionalMedicalMultiple} x medical tax credits`, -setup.additionalMedicalMultiple * credits),
            money('Plus: costs the scheme did not pay', setup.outOfPocketMedical),
            money(`Less: ${formatPercent(setup.additionalMedicalIncomePercent, 1)} of taxable income`, (-setup.additionalMedicalIncomePercent / 100) * assessment.taxable),
            money(`Credit: ${formatPercent(setup.additionalMedicalRate, 1)} of the amount above zero`, assessment.additionalMedicalCredit, 'total'),
          ],
    ),
  ]);
}

export function provisionalTestSection(setup: PropertySetup, year: TaxYear): HTMLElement {
  const dates = taxYearDates(setup, year.taxYear);
  const rental = year.portfolio;
  return section('Provisional tax test', `Not provisional if your taxable income is at or below ${formatRand(threshold(setup))}, or your rental profit plus taxable interest is ${formatRand(setup.provisionalThreshold)} or less.`, [
    ledger('Provisional test', [
      money('Rental profit (a loss counts as zero)', Math.max(0, rental.profit)),
      money('Taxable interest', year.interest),
      money('Total for the test', Math.max(0, rental.profit) + year.interest, 'total'),
      text('Result', year.provisional ? 'Provisional taxpayer: register on eFiling and submit two IRP6 returns' : 'Not a provisional taxpayer: pay the balance after the ITA34', 'total'),
    ]),
    year.provisional
      ? dataTable(
          'IRP6 payments',
          [{ label: 'Payment' }, { label: 'Due date' }, { label: 'Amount', numeric: true }],
          [
            ['First IRP6', dates.firstIrp6, formatRand(year.firstIrp6)],
            ['Second IRP6', dates.secondIrp6, formatRand(year.secondIrp6)],
            ['Third payment (voluntary)', dates.voluntaryPayment, 'Any balance'],
          ],
        )
      : null,
  ]);
}

export function howToPaySection(setup: PropertySetup, end: number, book: Ledger): HTMLElement {
  return section('How to pay the tax on your rent', 'Each month, set aside your share of the tax. Pay SARS from that savings account.', taxTable(setup, monthlyTax(setup, end, book)));
}

export function incomeTaxTable(setup: PropertySetup): HTMLElement {
  return collapsible('Income tax table', `The ${setup.taxYear} tax year. Base amounts are calculated from the bands in Setup.`, [
    dataTable(
      'Income tax bands',
      [{ label: 'Taxable income from' }, { label: 'Base tax', numeric: true }, { label: 'Rate above the start', numeric: true }],
      bandRows(setup.incomeBands).map((row) => [formatRand(row.from), formatRand(row.base), formatPercent(row.rate, 0)]),
    ),
  ]);
}

export function taxTable(setup: PropertySetup, plan: MonthlyTax): HTMLElement[] {
  const end = plan.year.taxYear;
  const dates = taxYearDates(setup, end);
  const rows = plan.months.map((month) => [
    month.label,
    formatRand(month.cashFlow),
    formatRand(month.paye),
    formatRand(month.setAside),
    month.payToSars > 0 ? formatRand(month.payToSars) : '',
    formatRand(month.saved),
    formatRand(month.leftAfterTax),
  ]);
  const owes = plan.year.balance >= 0;
  const after = owes
    ? plan.dueAfterYear > 0
      ? `After ${dates.end}: pay SARS ${formatRand(plan.dueAfterYear)} from your tax savings when it sends your assessment (ITA34).`
      : 'You pay the tax on your rent in the year with the two IRP6 payments.'
    : `SARS owes you a refund of about ${formatRand(-plan.year.balance)} after your assessment, because the rental runs at a loss.`;
  return [
    stats([
      { label: 'Tax on your rent this year', value: formatRand(plan.setAsideTotal) },
      { label: 'Set aside each month', value: formatRand(plan.months[0]?.setAside ?? 0) },
      { label: 'Provisional taxpayer', value: plan.year.provisional ? 'Yes' : 'No', tone: plan.year.provisional ? 'warn' : 'ok' },
      { label: 'PAYE from your salary', value: formatRand(plan.year.slip.monthlyPaye) },
    ]),
    dataTable(
      'Tax for each month',
      [
        { label: 'Month' },
        { label: 'Cash flow', numeric: true },
        { label: 'PAYE (your employer pays)', numeric: true },
        { label: 'Tax to set aside', numeric: true },
        { label: 'Pay to SARS', numeric: true },
        { label: 'Tax savings balance', numeric: true },
        { label: 'Left after tax', numeric: true },
      ],
      rows,
    ),
    notice(owes ? 'info' : 'ok', after),
    plan.year.provisional
      ? notice('warn', `You are a provisional taxpayer this year. Submit an IRP6 and pay by ${dates.firstIrp6} and by ${dates.secondIrp6}.`)
      : notice('info', 'Your employer deducts PAYE from your salary only. The tax on your rent is not in your PAYE, so move the "Tax to set aside" amount to a separate savings account on salary day.'),
  ];
}
