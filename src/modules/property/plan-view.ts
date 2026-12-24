import type { Child } from '../../core/dom';
import { projection } from '../../core/finance/calc';
import type { FinanceContext } from '../../core/finance/context';
import { formatPercent, formatRand } from '../../core/finance/data';
import { collapsible, dataTable, section, stats } from '../../core/finance/parts';

const yesNo = (value: boolean): string => (value ? 'Yes' : 'No');

// The portfolio year by year from the current tax year. Recorded months replace the estimates.
export function growthView(context: FinanceContext): Child[] {
  const { setup, current } = context;
  const rows = projection(setup, current, setup.projectionYears, context.ledgerStore.get());
  const last = rows[rows.length - 1];
  return [
    section(`Growth to the ${last?.year ?? current} tax year`, `The ${setup.taxYear} SARS tables and your salary stay the same for every year. Rent grows ${formatPercent(setup.rentEscalation, 1)}, costs ${formatPercent(setup.costEscalation, 1)}, and values ${formatPercent(setup.propertyGrowth, 1)} a year.`, [
      stats([
        { label: 'Value', value: formatRand(last?.value ?? 0) },
        { label: 'Bonds owed', value: formatRand(last?.balance ?? 0) },
        { label: 'Equity', value: formatRand(last?.equity ?? 0), tone: 'ok' },
        { label: 'Call account', value: formatRand(last?.callBalance ?? 0) },
        { label: 'Cash flow / month', value: formatRand(last?.tax.portfolio.cashMonth ?? 0), tone: (last?.tax.portfolio.cashMonth ?? 0) >= 0 ? 'ok' : 'warn' },
      ]),
    ]),
    section('Money from your salary and equity', 'A positive net effect goes into the Call account.', [
      dataTable(
        'Salary effect and equity',
        [{ label: 'Tax year' }, { label: 'Cash flow / month', numeric: true }, { label: 'Tax savings', numeric: true }, { label: 'Net effect', numeric: true }, { label: 'Call account', numeric: true }, { label: 'Value', numeric: true }, { label: 'Bonds owed', numeric: true }, { label: 'Equity', numeric: true }],
        rows.map((row) => [
          String(row.year),
          formatRand(row.tax.portfolio.cashMonth),
          formatRand(-row.monthlySavings),
          formatRand(row.netMonthly),
          formatRand(row.callBalance),
          formatRand(row.value),
          formatRand(row.balance),
          formatRand(row.equity),
        ]),
      ),
    ]),
    collapsible('Rental profit each year', 'All the properties you own. Profit grows because the rent increases and the bond interest decreases.', [
      dataTable(
        'Rental profit',
        [{ label: 'Tax year' }, { label: 'Rental income', numeric: true }, { label: 'Bond interest', numeric: true }, { label: 'Levies', numeric: true }, { label: 'Rates', numeric: true }, { label: 'Agent fees', numeric: true }, { label: 'Other costs', numeric: true }, { label: 'Rental profit', numeric: true }],
        rows.map((row) => {
          const totals = row.tax.portfolio.totals;
          const other = totals.insurance + totals.repairs + totals.otherDeductible;
          return [String(row.year), formatRand(row.tax.portfolio.income), formatRand(totals.bondInterest), formatRand(totals.levies), formatRand(totals.rates), formatRand(totals.agentFees), formatRand(other), formatRand(row.tax.portfolio.profit)];
        }),
      ),
    ]),
    collapsible('Tax each year', 'The tax on assessment less the PAYE on your salary.', [
      dataTable(
        'Tax each year',
        [{ label: 'Tax year' }, { label: 'Taxable income', numeric: true }, { label: 'Marginal', numeric: true }, { label: 'Tax on the rent', numeric: true }, { label: 'Save / month', numeric: true }, { label: 'Provisional' }, { label: 'IRP6 (first / second)', numeric: true }],
        rows.map((row) => [
          String(row.year),
          formatRand(row.tax.assessment.taxable),
          formatPercent(row.tax.assessment.marginal, 0),
          formatRand(row.tax.balance),
          formatRand(row.monthlySavings),
          yesNo(row.tax.provisional),
          row.tax.provisional ? `${formatRand(row.tax.firstIrp6)} / ${formatRand(row.tax.secondIrp6)}` : '',
        ]),
      ),
    ]),
  ];
}
