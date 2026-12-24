import { el, replaceChildren } from '../../core/dom';
import { ownedProperties, payslip, taxYear } from '../../core/finance/calc';
import { pickYear } from '../../core/finance/context';
import { exampleSetup, formatRand } from '../../core/finance/data';
import { setupGuide } from '../../core/finance/guide';
import { guideCard } from '../../core/finance/guide-view';
import { mountFinance } from '../../core/finance/load';
import { link, notice, section, type FinancePage } from '../../core/finance/parts';
import { mountSetup } from '../../core/finance/setup-view';
import { annualTaxSection, incomeTaxTable, medicalSection, payeSections, provisionalTestSection, taxStats, yearRow } from '../../core/finance/tax-sections';
import { mountTools } from '../../core/finance/tools-view';
import type { ModuleContext, Unmount } from '../../core/types';
import { ANNUITY_TOOL, IRP6_TOOL } from './tools';

const PAGE: FinancePage = {
  moduleId: 'tax',
  title: 'Personal tax',
  subtitle: 'Your salary, PAYE, and income tax for the year, in plain language.',
  tabs: [
    { id: 'summary', label: 'Summary' },
    { id: 'payslip', label: 'Payslip' },
    { id: 'return', label: 'Tax for the year' },
    { id: 'provisional', label: 'Provisional tax' },
    { id: 'annuity', label: 'Retirement annuity' },
    { id: 'setup', label: 'Setup' },
  ],
};

export function mount(root: HTMLElement, moduleContext: ModuleContext): Unmount {
  return mountFinance(root, moduleContext, PAGE, (content, context, tab, [first]) => {
    const { setup } = context;
    const book = context.ledgerStore.get();
    if (tab === 'setup') return mountSetup(content, context, 'tax', first);
    if (tab === 'provisional') return mountTools(content, context, [IRP6_TOOL], 'provisional', undefined, undefined);
    if (tab === 'annuity') return mountTools(content, context, [ANNUITY_TOOL], 'annuity', undefined, undefined);
    if (tab === 'payslip') return replaceChildren(content, payeSections(setup, payslip(setup, context.current)));
    if (tab === 'return') {
      const end = pickYear(context, first);
      const year = taxYear(setup, end, book);
      return replaceChildren(content, [
        yearRow(context, end, 'return'),
        annualTaxSection(year),
        year.portfolio.rentals.length > 0
          ? el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['The rental profit comes from your properties. ', link('See the rental schedule for your return', `#/property/tax/${end}`), '.'])
          : null,
        provisionalTestSection(setup, year),
        medicalSection(setup, year),
        incomeTaxTable(setup),
      ]);
    }
    const guide = setupGuide(setup, book, exampleSetup(), context.current, 'tax');
    const year = taxYear(setup, context.current, book);
    const owned = ownedProperties(setup);
    return replaceChildren(content, [
      guide.ready ? null : guideCard(guide),
      taxStats(setup, year),
      section('Where your tax comes from', 'Your salary is taxed through PAYE each month. Anything else is settled when SARS assesses your return.', [
        el('p', {}, [`Your employer takes ${formatRand(year.slip.monthlyPaye)} PAYE a month from your salary. `, link('See how it is worked out', '#/tax/payslip'), '.']),
        owned.length > 0
          ? el('p', {}, [`Your ${owned.length === 1 ? 'property adds' : `${owned.length} properties add`} a rental ${year.portfolio.profit >= 0 ? 'profit' : 'loss'} of ${formatRand(Math.abs(year.portfolio.profit))}. `, link('See the tax on your rent', '#/property/tax'), '.'])
          : el('p', {}, ['You have no rental property in your figures. ', link('Add one in Property investment', '#/property/setup/properties'), '.']),
        year.provisional ? notice('warn', 'You are a provisional taxpayer this year. Plan your two IRP6 payments on the Provisional tax tab.') : null,
        el('p', { class: 'muted small' }, [link('Finance calculators', '#/calculators'), ' has loan, affordability, vehicle, and savings calculators.']),
      ]),
    ]);
  });
}
