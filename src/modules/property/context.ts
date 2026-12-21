import type { Autosave } from './autosave';
import type { YearMonth } from './months';
import type { Ledger, PropertyProfile, PropertySetup, PropertyStatus } from './types';

// What every tab needs: the checked setup, the two stores, today's month, and the tax years to choose from.
export interface PropertyContext {
  readonly setup: PropertySetup;
  readonly setupStore: Autosave<PropertySetup>;
  readonly ledgerStore: Autosave<Ledger>;
  readonly canEdit: boolean;
  readonly today: YearMonth;
  readonly current: number;
  readonly years: readonly number[];
  readonly navigate: (path: string) => void;
}

// The property in the address, else the first with the preferred status, else the first.
export function pickProperty(setup: PropertySetup, id: string | undefined, prefer?: PropertyStatus): PropertyProfile | undefined {
  return setup.properties.find((property) => property.id === id) ?? setup.properties.find((property) => property.status === prefer) ?? setup.properties[0];
}

export function pickYear(context: PropertyContext, value: string | undefined): number {
  const year = Number(value);
  return context.years.includes(year) ? year : context.current;
}
