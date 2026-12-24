import type { Child } from '../../core/dom';
import { el } from '../../core/dom';
import { taxYear } from '../../core/finance/calc';
import { pickYear, type FinanceContext } from '../../core/finance/context';
import { formatRand } from '../../core/finance/data';
import { link } from '../../core/finance/parts';
import { howToPaySection, rentalScheduleSection, yearRow } from '../../core/finance/tax-sections';

// The tax side of the properties: what goes on the return, and how to pay the tax on the rent each month.
export function rentTaxView(context: FinanceContext, yearValue: string | undefined): Child[] {
  const end = pickYear(context, yearValue);
  const book = context.ledgerStore.get();
  const year = taxYear(context.setup, end, book);
  return [
    yearRow(context, end, 'tax'),
    el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, [
      `Your rentals ${year.portfolio.profit >= 0 ? 'add' : 'take'} ${formatRand(Math.abs(year.portfolio.profit))} ${year.portfolio.profit >= 0 ? 'to' : 'off'} your taxable income in the ${end} tax year. `,
      link('See your whole tax in Personal tax', `#/tax/return/${end}`),
      '.',
    ]),
    rentalScheduleSection(year.portfolio, end),
    howToPaySection(context.setup, end, book),
  ];
}
