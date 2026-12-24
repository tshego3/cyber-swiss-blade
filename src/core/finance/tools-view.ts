import { el, replaceChildren, type Child } from '../dom';
import { ownedProperties } from './calc';
import { pickProperty, type FinanceContext } from './context';
import { sanitiseSetup } from './data';
import { fieldFor, propertyFieldFor } from './fields';
import { propertyField, setupField, type PropertyBinding } from './inputs';
import { link, notice, picker, propertyChoices, section } from './parts';
import type { FlagKey, Ledger, NumberKey, PropertyProfile, PropertySetup, PropertyStatus } from './types';

export interface ToolInput {
  readonly setup: PropertySetup;
  readonly ledger: Ledger;
  readonly year: number;
  readonly owned?: PropertyProfile;
}

export interface PropertyToolInput extends ToolInput {
  readonly property: PropertyProfile;
}

interface ToolBase {
  readonly id: string;
  readonly title: string;
  readonly intro: string;
  readonly inputs: readonly (NumberKey | FlagKey)[];
  // A plain tool that can also use one of the properties you own, when you own any.
  readonly pickOwned?: boolean;
}

// A tool either works on its own, or on one property that you pick.
export type Tool =
  | (ToolBase & { readonly kind: 'plain'; readonly render: (input: ToolInput) => Child[] })
  | (ToolBase & { readonly kind: 'property'; readonly prefer?: PropertyStatus; readonly propertyInputs: readonly string[]; readonly render: (input: PropertyToolInput) => Child[] });

export const monthsText = (months: number): string => `${Math.floor(months / 12)} years ${months % 12} months`;

// One tool at a time: its inputs (part of the shared setup) and its result. "route" is the tab the tools live on.
export function mountTools(container: HTMLElement, context: FinanceContext, tools: readonly Tool[], route: string, toolId: string | undefined, propertyId: string | undefined): void {
  const tool = tools.find((candidate) => candidate.id === toolId) ?? tools[0];
  if (!tool) return;
  const { setupStore: store, canEdit } = context;
  const ownedChoices = ownedProperties(context.setup);
  const original = tool.kind === 'property' ? pickProperty(context.setup, propertyId, tool.prefer) : tool.pickOwned ? (ownedChoices.find((item) => item.id === propertyId) ?? ownedChoices[0]) : undefined;
  const output = el('div', { class: 'stack' });
  const binding: PropertyBinding | null = original
    ? {
        get: () => store.get().properties.find((property) => property.id === original.id) ?? original,
        set: (next) => store.set({ ...store.get(), properties: store.get().properties.map((property) => (property.id === original.id ? next : property)) }),
      }
    : null;
  const refresh = (): void => {
    const setup = sanitiseSetup(store.get());
    const base = { setup, ledger: context.ledgerStore.get(), year: context.current };
    if (tool.kind === 'plain') return replaceChildren(output, tool.render({ ...base, owned: setup.properties.find((item) => item.id === original?.id) }));
    const property = setup.properties.find((item) => item.id === original?.id) ?? original;
    replaceChildren(output, property ? tool.render({ ...base, property }) : [notice('info', 'Add a property first.')]);
  };
  const inputs = [
    ...(tool.kind === 'property' && binding
      ? tool.propertyInputs.flatMap((key) => {
          const item = propertyFieldFor(key);
          return item ? [propertyField(item, binding, canEdit, refresh)] : [];
        })
      : []),
    ...tool.inputs.flatMap((key) => {
      const item = fieldFor(key);
      return item ? [setupField(item, store, canEdit, refresh)] : [];
    }),
  ];
  const noProperty = tool.kind === 'property' && !original;
  const noOwned = tool.kind === 'property' && tool.prefer === 'owned' && ownedProperties(context.setup).length === 0 && original !== undefined;
  const path = (id: string, property?: string): string => [route, id, property].filter(Boolean).join('/');
  if (!noProperty) refresh();
  replaceChildren(container, [
    el('div', { class: 'prop-picker' }, [
      tools.length > 1 && picker('Tool', tools.map((candidate) => ({ value: candidate.id, label: candidate.title })), tool.id, (id) => context.navigate(path(id, original?.id))),
      original && picker('Property', tool.kind === 'plain' ? propertyChoices({ ...context.setup, properties: ownedChoices }) : propertyChoices(context.setup), original.id, (id) => context.navigate(path(tool.id, id))),
      store.status,
    ]),
    noProperty ? el('p', { class: 'prop-notice', attrs: { 'data-tone': 'info' } }, ['This tool works on a property. ', link('Add a property in Property investment', '#/property/setup/properties'), '.']) : null,
    noOwned ? notice('info', 'You do not own a property yet, so this uses the property you are considering.') : null,
    section(tool.title, tool.intro, [el('div', { class: 'prop-fields' }, inputs), inputs.length > 0 && el('p', { class: 'muted small', text: 'Changes here update your setup, so every Finance page uses them.' })]),
    noProperty ? null : section('Result', '', [output]),
  ]);
}
