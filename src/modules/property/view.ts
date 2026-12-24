import { el, replaceChildren } from '../../core/dom';
import { exampleSetup } from '../../core/finance/data';
import { setupGuide } from '../../core/finance/guide';
import { guideCard } from '../../core/finance/guide-view';
import { mountFinance } from '../../core/finance/load';
import { link, notice, type FinancePage } from '../../core/finance/parts';
import { mountSetup } from '../../core/finance/setup-view';
import type { ModuleContext, Unmount } from '../../core/types';
import { emptyState } from '../../core/ui';
import { mountDecisions } from './decisions-view';
import { mountIncome } from './income-view';
import { growthView } from './plan-view';
import { propertyView, summaryView } from './report-view';
import { rentTaxView } from './rent-tax-view';

const PAGE: FinancePage = {
  moduleId: 'property',
  title: 'Property investment',
  subtitle: 'Your rental properties: what they cost, what they earn, the tax on the rent, and the decisions ahead.',
  tabs: [
    { id: 'summary', label: 'Summary' },
    { id: 'income', label: 'Income & expenses' },
    { id: 'property', label: 'Property' },
    { id: 'tax', label: 'Tax on rent' },
    { id: 'growth', label: 'Growth' },
    { id: 'decisions', label: 'Decisions' },
    { id: 'setup', label: 'Setup' },
  ],
};

export function mount(root: HTMLElement, moduleContext: ModuleContext): Unmount {
  return mountFinance(root, moduleContext, PAGE, (content, context, tab, [first, second]) => {
    const guide = setupGuide(context.setup, context.ledgerStore.get(), exampleSetup(), context.current);
    const reminder = guide.ready ? null : el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, [`These figures are still partly the example figures (${guide.requiredDone} of ${guide.required} getting-started steps done). `, link('See what is left', '#/property/summary'), '.']);
    if (tab === 'setup') return mountSetup(content, context, 'property', first);
    if (context.setup.properties.length === 0) {
      const add = el('a', { class: 'button button-primary', text: 'Add a property', attrs: { href: '#/property/setup/properties' } });
      return replaceChildren(content, [emptyState({ icon: 'building', title: 'No properties yet', text: 'Add the property you own, or one you are thinking of buying.', action: add })]);
    }
    if (tab === 'decisions') return mountDecisions(content, context, first, second);
    if (tab === 'income') return mountIncome(content, context, first, second);
    if (tab === 'property') return replaceChildren(content, [reminder, ...propertyView(context, first)]);
    if (tab === 'growth') return replaceChildren(content, [reminder, ...growthView(context)]);
    if (tab === 'tax') return replaceChildren(content, [reminder, ...rentTaxView(context, first)]);
    return replaceChildren(content, [
      guide.ready ? null : guideCard(guide),
      ...summaryView(context),
      notice('info', 'Your salary and the tax on it are in Personal tax. General calculators, such as loans and savings, are in Finance calculators.'),
    ]);
  });
}
