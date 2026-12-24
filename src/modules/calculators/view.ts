import { el } from '../../core/dom';
import { formatPercent, formatRand } from '../../core/finance/data';
import { mountFinance } from '../../core/finance/load';
import { dataTable, ledger as statement, link, money, notice, stats, text, type FinancePage } from '../../core/finance/parts';
import { buyingPower, loanRepayment, savingsGrowth, vehicleOptions } from '../../core/finance/tools';
import { monthsText, mountTools, type Tool } from '../../core/finance/tools-view';
import type { ModuleContext, Unmount } from '../../core/types';

const TOOLS: readonly Tool[] = [
  {
    id: 'loan',
    kind: 'plain',
    title: 'Loan or bond repayment',
    intro: 'The monthly instalment on a loan or a bond, the interest over the term, and what paying a little extra each month saves.',
    inputs: ['loanAmount', 'loanPrimeMargin', 'loanTermMonths', 'extraMonthlyPayment', 'repoRate'],
    render: ({ setup }) => {
      const result = loanRepayment(setup);
      return [
        stats([
          { label: 'Interest rate', value: formatPercent(result.rate) },
          { label: 'Bond instalment', value: formatRand(result.standard.instalment) },
          { label: 'Interest over the term', value: formatRand(result.standard.interest) },
          { label: 'Interest saved with the extra', value: formatRand(result.interestSaved), tone: 'ok' },
        ]),
        statement('Loan', [
          money('Amount borrowed', setup.loanAmount),
          money('Instalment', result.standard.instalment),
          money('Total you pay back', result.standard.totalPaid),
          money('Of which interest', result.standard.interest, 'total'),
          money(`Instalment with ${formatRand(setup.extraMonthlyPayment)} extra`, result.standard.instalment + setup.extraMonthlyPayment),
          text('Paid off in', monthsText(result.extraMonths)),
          text('Months saved', monthsText(result.monthsSaved), 'sub'),
          money('Interest saved', result.interestSaved, 'total'),
        ]),
        el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['For a bond on a rental property, the interest is a tax deduction. ', link('Compare paying it off with investing', '#/property/decisions/payoff'), '.']),
      ];
    },
  },
  {
    id: 'afford',
    kind: 'plain',
    title: 'What can a bank lend me?',
    intro: 'Banks keep your bond instalments below a share of your gross income. This takes off the bonds you already pay on the properties you own.',
    inputs: ['monthlySalary', 'otherMonthlyTaxable', 'maxInstalmentToIncome', 'bankRentCountedPercent', 'loanPrimeMargin', 'loanTermMonths', 'loanDepositPercent'],
    render: ({ setup }) => {
      const result = buyingPower(setup);
      return [
        stats([
          { label: 'Instalment you can still afford', value: formatRand(result.maxInstalment) },
          { label: 'Largest new bond', value: formatRand(result.maxBond) },
          { label: 'Largest price', value: formatRand(result.maxPrice), tone: 'ok' },
        ]),
        statement('Affordability', [
          money('Gross monthly income', result.grossMonthly),
          money(`Rent the bank counts (${formatPercent(setup.bankRentCountedPercent, 0)})`, result.rentCounted),
          money(`Bank limit (${formatPercent(setup.maxInstalmentToIncome, 0)})`, result.limit),
          money('Less: the bonds you already pay', -result.existing),
          money('Instalment you can still afford', result.maxInstalment, 'total'),
          text('Bond rate and term', `${formatPercent(result.rate)}, ${monthsText(setup.loanTermMonths)}`),
          money('Largest new bond', result.maxBond, 'total'),
          money(`Largest price with a ${formatPercent(setup.loanDepositPercent, 0)} deposit`, result.maxPrice, 'total'),
        ]),
        el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['Found a property? ', link('Add it in Property investment and run the deal analyser', '#/property/setup/properties'), '.']),
      ];
    },
  },
  {
    id: 'vehicle',
    kind: 'plain',
    title: 'Vehicle finance',
    intro: 'The instalment on vehicle finance. If you own a property, it compares that with using the access bond on it.',
    inputs: ['vehiclePrice', 'vehicleTermMonths', 'vehicleMargin'],
    pickOwned: true,
    render: ({ setup, owned }) => {
      const result = vehicleOptions(setup, owned);
      const loans = result.accessBond ? [result.standard, result.accessBond] : [result.standard];
      return [
        dataTable(
          'Vehicle finance',
          [{ label: 'Finance' }, { label: 'Rate', numeric: true }, { label: 'Instalment', numeric: true }, { label: 'Total paid', numeric: true }, { label: 'Interest', numeric: true }],
          loans.map((loan) => [loan.label, formatPercent(loan.rate), formatRand(loan.instalment), formatRand(loan.totalPaid), formatRand(loan.interest)]),
        ),
        result.accessBond
          ? statement('Vehicle saving', [money('Monthly saving with the access bond', result.monthlySaving), money(`Interest saving over ${monthsText(setup.vehicleTermMonths)}`, result.totalSaving, 'total')])
          : el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['Own a property with an access bond? ', link('Add it in Property investment', '#/property/setup/properties'), ' to compare the two.']),
        result.accessBond ? notice('warn', 'With the access bond, your property is the security for the vehicle. The interest on a private vehicle is not a tax deduction. Pay it back over the vehicle term, not the bond term.') : null,
      ];
    },
  },
  {
    id: 'savings',
    kind: 'plain',
    title: 'Savings growth',
    intro: 'What a monthly saving grows to, and what that is worth in today\u2019s money after inflation.',
    inputs: ['savingsMonthly', 'savingsYears', 'savingsRate', 'investTaxFree', 'inflationRate'],
    render: ({ setup, ledger, year }) => {
      const result = savingsGrowth(setup, year, ledger);
      return [
        stats([
          { label: 'You put in', value: formatRand(result.contributed) },
          { label: 'Value at the end', value: formatRand(result.futureValue), tone: 'ok' },
          { label: 'Growth', value: formatRand(result.growth) },
          { label: 'In today\u2019s money', value: formatRand(result.todaysValue) },
        ]),
        notice('info', setup.investTaxFree ? 'In a tax-free savings account the growth is not taxed. Keep within its yearly and lifetime limits.' : `The growth is taxed at your marginal rate, so it grows at ${formatPercent(result.rate)} after tax.`),
        el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['Saving for retirement? ', link('See the tax a retirement annuity saves', '#/tax/annuity'), '.']),
      ];
    },
  },
];

const PAGE: FinancePage = {
  moduleId: 'calculators',
  title: 'Finance calculators',
  subtitle: 'Everyday money calculators that use your own figures.',
  tabs: [{ id: 'tools', label: 'Calculators' }],
};

export function mount(root: HTMLElement, moduleContext: ModuleContext): Unmount {
  return mountFinance(root, moduleContext, PAGE, (content, context, _tab, [toolId, propertyId]) => {
    mountTools(content, context, TOOLS, 'tools', toolId, propertyId);
  });
}
