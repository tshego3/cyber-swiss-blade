import './finance.css';
import { el, replaceChildren } from '../dom';
import type { ModuleContext, Unmount } from '../types';
import { errorState, loadingState } from '../ui';
import { autosave, type Autosave } from './autosave';
import { currentTaxYear, yearRange } from './calc';
import type { FinanceContext } from './context';
import { adoptDeviceData, loadLedger, loadSetup, sanitiseSetup, saveLedger, saveSetup } from './data';
import { todayMonth } from './months';
import { financeHeader, type FinancePage } from './parts';
import type { Ledger, PropertySetup } from './types';

export type FinanceRender = (content: HTMLElement, context: FinanceContext, tab: string, params: readonly string[]) => void;

// Loads the shared finance setup and records once, and hands them to the module's page.
export function mountFinance(root: HTMLElement, moduleContext: ModuleContext, page: FinancePage, render: FinanceRender): Unmount {
  const [section, ...params] = moduleContext.path;
  const tab = page.tabs.find((item) => item.id === section)?.id ?? page.tabs[0]?.id ?? '';
  const userId = moduleContext.user?.id ?? '';
  const content = el('div', { class: 'stack-lg prop' });
  let disposed = false;
  const stores: { setup?: Autosave<PropertySetup>; ledger?: Autosave<Ledger> } = {};

  const load = async (): Promise<void> => {
    replaceChildren(content, [loadingState('Loading your figures')]);
    try {
      await adoptDeviceData(userId);
      const loaded = await loadSetup(userId);
      const book = await loadLedger(userId, loaded.setup.properties[0]?.id ?? '');
      if (disposed) return;
      const setupStore = autosave(loaded.setup, (next) => saveSetup(userId, next), 'setup');
      const ledgerStore = autosave(book, (next) => saveLedger(userId, next), 'income and expenses');
      stores.setup = setupStore;
      stores.ledger = ledgerStore;
      const setup = sanitiseSetup(loaded.setup);
      const today = todayMonth(new Date());
      const context: FinanceContext = { setup, setupStore, ledgerStore, canEdit: moduleContext.canEdit, today, current: currentTaxYear(setup, today), years: yearRange(setup, today), navigate: moduleContext.navigate };
      render(content, context, tab, params);
    } catch (error) {
      console.error('Finance setup failed to load', error);
      if (!disposed) replaceChildren(content, [errorState('Unable to load your figures.', () => void load())]);
    }
  };

  root.append(financeHeader(page, tab), content);
  void load();
  return () => {
    disposed = true;
    stores.setup?.flush();
    stores.ledger?.flush();
    root.replaceChildren();
  };
}
