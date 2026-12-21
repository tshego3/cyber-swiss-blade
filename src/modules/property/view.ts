import './property.css';
import { el, replaceChildren } from '../../core/dom';
import type { ModuleContext, Unmount } from '../../core/types';
import { emptyState, errorState, loadingState } from '../../core/ui';
import { autosave, type Autosave } from './autosave';
import { currentTaxYear, yearRange } from './calc';
import { mountCalculators } from './calculators-view';
import type { PropertyContext } from './context';
import { loadLedger, loadSetup, sanitiseSetup, saveLedger, saveSetup } from './data';
import { mountIncome } from './income-view';
import { todayMonth } from './months';
import { isPropertyTab, notice, propertyHeader, type PropertyTab } from './parts';
import { growthView } from './plan-view';
import { propertyView, summaryView } from './report-view';
import { mountSetup } from './setup-view';
import { taxView } from './tax-view';
import type { Ledger, PropertySetup } from './types';

export function mount(root: HTMLElement, moduleContext: ModuleContext): Unmount {
  const [section, first, second] = moduleContext.path;
  const tab: PropertyTab = isPropertyTab(section) ? section : 'summary';
  const userId = moduleContext.user?.id ?? '';
  const content = el('div', { class: 'stack-lg prop' });
  let disposed = false;
  const stores: { setup?: Autosave<PropertySetup>; ledger?: Autosave<Ledger> } = {};

  const render = (context: PropertyContext, saved: boolean): void => {
    const example = saved ? null : notice('info', 'These are example figures. Fill in Setup: about you and your properties. Everything else uses sensible defaults.');
    if (tab === 'setup') return mountSetup(content, context);
    if (context.setup.properties.length === 0) {
      const add = el('a', { class: 'button button-primary', text: 'Add a property in Setup', attrs: { href: '#/property/setup' } });
      return replaceChildren(content, [emptyState({ icon: 'building', title: 'No properties yet', text: 'Add the property you own, or one you are thinking of buying.', action: add })]);
    }
    if (tab === 'calculators') return mountCalculators(content, context, first, second);
    if (tab === 'income') return mountIncome(content, context, first, second);
    if (tab === 'property') return replaceChildren(content, [example, ...propertyView(context, first)]);
    if (tab === 'growth') return replaceChildren(content, [example, ...growthView(context)]);
    if (tab === 'tax') return replaceChildren(content, [example, ...taxView(context, first)]);
    return replaceChildren(content, [example, ...summaryView(context)]);
  };

  const load = async (): Promise<void> => {
    replaceChildren(content, [loadingState('Loading your setup')]);
    try {
      const loaded = await loadSetup(userId);
      const book = await loadLedger(userId, loaded.setup.properties[0]?.id ?? '');
      if (disposed) return;
      const setupStore = autosave(loaded.setup, (next) => saveSetup(userId, next), 'setup');
      const ledgerStore = autosave(book, (next) => saveLedger(userId, next), 'income and expenses');
      stores.setup = setupStore;
      stores.ledger = ledgerStore;
      const setup = sanitiseSetup(loaded.setup);
      const today = todayMonth(new Date());
      render(
        { setup, setupStore, ledgerStore, canEdit: moduleContext.canEdit, today, current: currentTaxYear(setup, today), years: yearRange(setup, today), navigate: moduleContext.navigate },
        loaded.saved || book.entries.length > 0,
      );
    } catch (error) {
      console.error('Property setup failed to load', error);
      if (!disposed) replaceChildren(content, [errorState('Unable to load your property setup.', () => void load())]);
    }
  };

  root.append(propertyHeader(tab, []), content);
  void load();
  return () => {
    disposed = true;
    stores.setup?.flush();
    stores.ledger?.flush();
    root.replaceChildren();
  };
}
