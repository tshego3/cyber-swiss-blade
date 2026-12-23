import { el, type Child } from '../../core/dom';
import { button, downloadBlob } from '../../core/ui';
import { bandRows, isSeniorOrDisabled, monthlyTax, round2, taxYear, taxYearDates, threshold, type MonthFigures, type PortfolioYear } from './calc';
import { pickYear, type PropertyContext } from './context';
import { taxTable } from './income-view';
import { formatPercent, formatRand } from './data';
import { collapsible, dataTable, ledger, money, notice, picker, section, stats, text, yearChoices } from './parts';
import type { LedgerItem } from './types';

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

export function taxView(context: PropertyContext, yearValue: string | undefined): Child[] {
  const { setup } = context;
  const book = context.ledgerStore.get();
  const end = pickYear(context, yearValue);
  const year = taxYear(setup, end, book);
  const { slip, portfolio: rental, assessment } = year;
  const schedule = rentalSchedule(rental);
  const savings = round2(year.monthlySavings);
  const owes = year.balance >= 0;
  const cashFromSalary = round2(rental.cashMonth - savings);
  const credits = slip.medicalCreditMonthly * 12;
  const contributions = (setup.medicalContribution + setup.employerMedicalBenefit) * 12;
  const elderly = isSeniorOrDisabled(setup);
  const dates = taxYearDates(setup, end);

  return [
    el('div', { class: 'prop-picker' }, [
      picker('Tax year', yearChoices(context.years, context.current), String(end), (value) => context.navigate(`tax/${value}`), 'Later years use the same SARS tables and your salary, with the rent and cost increases.'),
    ]),
    section(`Your tax for the ${end} tax year`, `${dates.start} to ${dates.end}.`, [
      stats([
        { label: 'Monthly PAYE', value: formatRand(slip.monthlyPaye) },
        { label: 'Rental profit', value: formatRand(rental.profit), tone: rental.profit >= 0 ? undefined : 'info' },
        { label: owes ? 'Balance you owe SARS' : 'Refund from SARS', value: formatRand(Math.abs(year.balance)), tone: owes ? 'warn' : 'ok' },
        { label: 'Monthly tax savings', value: formatRand(savings) },
        { label: 'Marginal rate', value: formatPercent(assessment.marginal, 0) },
        { label: 'Provisional taxpayer', value: year.provisional ? 'Yes' : 'No', tone: year.provisional ? 'warn' : 'ok' },
      ]),
    ]),
    collapsible('Monthly PAYE on your salary', 'Six steps. PAYE includes only your salary. Your employer does not know about your rent.', [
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
      ledger('Take-home pay', [
        money('Cash salary and other taxable pay', slip.cash),
        money('Less: PAYE', -slip.monthlyPaye),
        money(`Less: UIF (${formatPercent(setup.uifPercent, 0)} up to ${formatRand(setup.uifCeiling)})`, -slip.uif),
        money('Less: pension', -setup.pensionContribution),
        money('Less: medical aid', -setup.medicalContribution),
        setup.otherNetDeductions > 0 ? money('Less: deductions after tax', -setup.otherNetDeductions) : null,
        money('Take-home pay', slip.netPay, 'total'),
      ].filter((line) => line !== null)),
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
        : null,
      slip.ytdMonths > 0 && Math.abs(slip.ytdTaxDue - slip.ytdTaxPaid) > 1
        ? notice('warn', 'The tax due to date differs from your payslip by more than R1. Check the year-to-date figures in Setup, and the taxable company contributions.')
        : null,
      slip.contributions > slip.retirementDeduction
        ? notice('info', `Your retirement contributions are ${formatRand(slip.contributions - slip.retirementDeduction)} above the limit. SARS carries the excess forward to the next tax year.`)
        : null,
      notice('info', slip.ytdMonths > 0 ? 'PAYE is worked out as payroll does: each month the earnings to date become an annual figure, and the tax due to date less the tax already paid is that month\u2019s PAYE. A bonus is taxed in full in the month it is paid; a higher regular amount, such as an incentive, raises the PAYE of the months after it. Use the IRP5 figure on your return.' : 'Payroll works out PAYE each month from your earnings to date. Enter your payslip year to date in Setup to match your payslip. Use the IRP5 figure on your return.'),
    ]),
    section('Rental income for your tax return', rental.recordedMonths > 0 ? `${rental.recordedMonths} property months come from Income & expenses; the others are estimates. Use the bank\u2019s interest certificates on your return.` : 'All months are estimates. Record your statements in Income & expenses to replace them.', [
      schedule.table,
      el('div', { class: 'row' }, [button({ label: 'Download the schedule (CSV)', icon: 'download', onClick: () => downloadBlob(new Blob([schedule.csv], { type: 'text/csv' }), `rental-schedule-${end}.csv`) })]),
      notice('info', 'On the ITR12, declare each property on its own. Do not claim the capital part of the bond, bond cover (usually), improvements, or transfer and bond registration fees.'),
    ]),
    section('Annual tax: salary plus rental profit', 'SARS adds the rental profit to your taxable income and calculates the tax again on the total.', [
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
      ledger('Monthly total', [
        money('PAYE (your employer deducts it)', slip.monthlyPaye),
        money('Tax on rental profit (you save it)', savings),
        money('Total income tax / month', slip.monthlyPaye + savings, 'total'),
        money('Property cash flow / month', rental.cashMonth),
        money('Less: tax savings', -savings),
        money('Net effect on your salary / month', cashFromSalary, 'total'),
        money('Money left for living costs', slip.netPay + cashFromSalary, 'sub'),
      ]),
      year.ringFenceRisk ? notice('bad', 'Your income is in the top band and the rental has a loss. SARS can ring-fence the loss. Ask a registered tax practitioner.') : null,
    ]),
    collapsible('Additional medical tax credit check', 'SARS calculates it only on assessment.', [
      ledger(
        'Additional medical credit',
        elderly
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
    ]),
    section('Provisional tax test', `Not provisional if your taxable income is at or below ${formatRand(threshold(setup))}, or your rental profit plus taxable interest is ${formatRand(setup.provisionalThreshold)} or less.`, [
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
    ]),
    section('How to pay the tax on your rent', 'Each month, set aside your share of the tax. Pay SARS from that savings account.', taxTable(setup, monthlyTax(setup, end, book))),
    collapsible('Income tax table', `The ${setup.taxYear} tax year. Base amounts are calculated from the bands in Setup.`, [
      dataTable(
        'Income tax bands',
        [{ label: 'Taxable income from' }, { label: 'Base tax', numeric: true }, { label: 'Rate above the start', numeric: true }],
        bandRows(setup.incomeBands).map((row) => [formatRand(row.from), formatRand(row.base), formatPercent(row.rate, 0)]),
      ),
    ]),
  ];
}
