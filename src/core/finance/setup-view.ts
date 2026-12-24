import { el, replaceChildren, type Child } from '../dom';
import { button, confirmAction, downloadBlob, field, toast } from '../ui';
import { newId } from '../format';
import { bandTax, ownedProperties, payslip, primeRate, purchase, round2, taxYear } from './calc';
import type { FinanceContext } from './context';
import { dropProperty, exampleSetup, MAX_BANDS, MAX_PROPERTIES, formatPercent, formatRand, newProperty, parseSetup, sanitiseSetup } from './data';
import { FIELD_GROUPS, PROPERTY_ADVANCED, PROPERTY_BASIC, type FinanceScope, type SetupSection } from './fields';
import { setupGuide } from './guide';
import { guideCard } from './guide-view';
import { numberInput, propertyField, propertyNameField, propertyStatusField, setupField, type PropertyBinding } from './inputs';
import { collapsible, section, stats } from './parts';
import type { BandKey, Ledger, PropertyProfile, PropertySetup, TaxBand } from './types';

export function preview(setup: PropertySetup, ledger: Ledger, year: number): HTMLElement {
  const tax = taxYear(setup, year, ledger);
  const savings = round2(tax.monthlySavings);
  const net = round2(tax.portfolio.cashMonth - savings);
  const owned = ownedProperties(setup);
  return stats([
    { label: 'Properties you own', value: String(owned.length) },
    { label: 'Bonds / month', value: formatRand(owned.reduce((sum, property) => sum + purchase(setup, property).instalment, 0)) },
    { label: 'Monthly PAYE', value: formatRand(payslip(setup, year).monthlyPaye) },
    { label: `Rental profit (${year})`, value: formatRand(tax.portfolio.profit) },
    { label: 'Tax savings / month', value: formatRand(savings) },
    { label: 'Net effect on salary / month', value: formatRand(net), tone: net >= 0 ? 'ok' : 'warn' },
    { label: 'Prime rate', value: formatPercent(primeRate(setup)) },
  ]);
}

export function mountSetup(container: HTMLElement, context: FinanceContext, scope: FinanceScope, focus?: string): void {
  const { setupStore: store, ledgerStore, canEdit } = context;
  const previewBox = el('div', { class: 'prop-preview-body' });
  const form = el('form', { class: 'stack', attrs: { novalidate: true } });
  const guideBox = el('div');
  const refresh = (): void => {
    const current = sanitiseSetup(store.get());
    replaceChildren(previewBox, [preview(current, ledgerStore.get(), context.current)]);
    const open = guideBox.querySelector('details')?.open;
    const card = guideCard(setupGuide(current, ledgerStore.get(), exampleSetup(), context.current, scope === 'tax' ? 'tax' : 'property'));
    if (open !== undefined) card.toggleAttribute('open', open);
    replaceChildren(guideBox, [card]);
  };
  const update = (next: PropertySetup): void => {
    store.set(next);
    refresh();
  };
  refresh();

  const bandInput = (value: number, label: string, onValue: (value: number) => void): HTMLInputElement =>
    numberInput({ value, label, step: 1, disabled: !canEdit, onValue: (next) => (next === null ? undefined : onValue(next)) });

  const bandEditor = (key: BandKey, label: string): HTMLElement => {
    const body = el('div', { class: 'stack' });
    const bases: HTMLElement[] = [];
    // The base of a band is the tax on its start, so it matches the band even before the bands are sorted.
    const refreshBases = (): void => {
      const sorted = sanitiseSetup(store.get())[key];
      store.get()[key].forEach((band, index) => {
        const base = bases[index];
        if (base) base.textContent = `Base ${formatRand(bandTax(Math.max(0, band.from), sorted))}`;
      });
    };
    // Reads the current bands on each edit, so an edit to one field keeps the edits to the others.
    const edit = (index: number, change: Partial<TaxBand>): void => {
      update({ ...store.get(), [key]: store.get()[key].map((item, at) => (at === index ? { ...item, ...change } : item)) });
      refreshBases();
    };
    const render = (): void => {
      const bands = store.get()[key];
      bases.length = 0;
      replaceChildren(body, [
        ...bands.map((band, index) => {
          const base = el('span', { class: 'prop-band-base mono muted small' });
          bases.push(base);
          return el('div', { class: 'prop-band' }, [
            field(index === 0 ? 'From (R)' : '', bandInput(band.from, `${label} ${index + 1}: from`, (value) => edit(index, { from: value }))),
            field(index === 0 ? 'Rate (%)' : '', bandInput(band.rate, `${label} ${index + 1}: rate`, (value) => edit(index, { rate: value }))),
            base,
            canEdit &&
              button({
                label: `Remove band ${index + 1}`,
                icon: 'trash',
                iconOnly: true,
                variant: 'ghost',
                disabled: bands.length <= 1,
                onClick: () => {
                  update({ ...store.get(), [key]: store.get()[key].filter((_, at) => at !== index) });
                  render();
                },
              }),
          ]);
        }),
        canEdit &&
          bands.length < MAX_BANDS &&
          button({
            label: 'Add band',
            icon: 'plus',
            variant: 'ghost',
            onClick: () => {
              const current = store.get()[key];
              const last = current[current.length - 1];
              update({ ...store.get(), [key]: [...current, { from: last?.from ?? 0, rate: last?.rate ?? 0 }] });
              render();
            },
          }),
      ]);
      refreshBases();
    };
    render();
    return el('fieldset', { class: 'prop-bands' }, [el('legend', { class: 'field-label', text: label }), body]);
  };

  const groupBody = (group: (typeof FIELD_GROUPS)[number], defaults?: PropertySetup): Child[] => [
    el('div', { class: 'prop-fields' }, group.fields.map((item) => setupField(item, store, canEdit, refresh, defaults))),
    ...(group.bands ?? []).map((band) => bandEditor(band.key, band.label)),
  ];

  const binding = (original: PropertyProfile): PropertyBinding => ({
    get: () => store.get().properties.find((property) => property.id === original.id) ?? original,
    set: (next) => update({ ...store.get(), properties: store.get().properties.map((property) => (property.id === original.id ? next : property)) }),
  });

  const exampleProperty = exampleSetup().properties[0];

  const removeProperty = async (property: PropertyProfile): Promise<void> => {
    const confirmed = await confirmAction(`Remove ${property.name}?`, 'The property and its recorded income and expenses are removed from this device.', 'Remove');
    if (!confirmed) return;
    update({ ...store.get(), properties: store.get().properties.filter((item) => item.id !== property.id) });
    ledgerStore.set(dropProperty(ledgerStore.get(), property.id));
    renderForm();
  };

  const addProperty = (): void => {
    const count = store.get().properties.length;
    const created = newProperty(newId(), `Property ${count + 1}`, context.today);
    if (!created || count >= MAX_PROPERTIES) return;
    update({ ...store.get(), properties: [...store.get().properties, created] });
    renderForm();
    toast('Property added. Fill in its price, bond, and rent.', 'success');
  };

  const propertyCard = (property: PropertyProfile): HTMLElement => {
    const bound = binding(property);
    return section(property.name, property.status === 'owned' ? 'You own it. It counts in your tax.' : 'You are considering it. Open the deal analyser on the Calculators tab.', [
      el('div', { class: 'prop-fields' }, [
        propertyNameField(bound, canEdit, refresh),
        propertyStatusField(bound, canEdit, refresh),
        ...PROPERTY_BASIC.map((item) => propertyField(item, bound, canEdit, refresh)),
      ]),
      collapsible('More about this property (optional)', 'Purchase costs, the bond term, insurance, repairs, and empty months. The defaults suit most properties.', [
        el('div', { class: 'prop-fields' }, PROPERTY_ADVANCED.map((item) => propertyField(item, bound, canEdit, refresh, exampleProperty))),
      ]),
      canEdit && el('div', { class: 'row' }, [button({ label: `Remove ${property.name}`, icon: 'trash', variant: 'ghost', onClick: () => void removeProperty(property) })]),
    ]);
  };

  const step = (id: SetupSection, number: number): HTMLElement | null => {
    const group = FIELD_GROUPS.find((item) => item.id === id);
    if (!group) return null;
    const card = section(`${number}. ${group.title}${group.optional ? ' (optional)' : ''}`, group.description, groupBody(group));
    card.dataset.section = id;
    return card;
  };

  const propertySteps = (properties: readonly PropertyProfile[]): Child[] => [
    el('div', { class: 'prop-section-head prop-advanced-head', attrs: { 'data-section': 'properties' } }, [
      el('h2', { class: 'section-title', text: '1. Your properties' }),
      el('p', { class: 'muted small', text: 'Add each property you own, and any you are thinking of buying. Set the status to "I own it" once you have bought it.' }),
    ]),
    ...properties.map(propertyCard),
    canEdit && properties.length < MAX_PROPERTIES && el('div', { class: 'row' }, [button({ label: 'Add a property', icon: 'plus', variant: 'primary', onClick: addProperty })]),
    step('rate', 2),
  ];

  const renderForm = (): void => {
    const defaults = exampleSetup();
    replaceChildren(form, [
      ...(scope === 'tax' ? [step('pay', 1), step('payslip', 2)] : []),
      ...(scope === 'property' ? propertySteps(store.get().properties) : []),
      el('div', { class: 'prop-section-head prop-advanced-head' }, [
        el('h2', { class: 'section-title', text: 'Advanced settings' }),
        el('p', { class: 'muted small', text: 'You do not need these to start. Every figure below already has a sensible default; open a group only if you know a better figure.' }),
      ]),
      ...FIELD_GROUPS.filter((group) => !group.basic && group.scope === scope).map((group) => collapsible(group.title, group.description, groupBody(group, defaults))),
    ]);
  };

  const replaceSetup = (next: PropertySetup, message: string): void => {
    update(next);
    renderForm();
    toast(message, 'success');
  };

  const exportSetup = (): void => {
    downloadBlob(new Blob([JSON.stringify(store.get(), null, 2)], { type: 'application/json' }), `property-setup-${store.get().taxYear}.json`);
  };

  const importInput = el('input', { class: 'visually-hidden', attrs: { type: 'file', accept: 'application/json,.json', 'aria-label': 'Import a setup file' } });
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    void file
      .text()
      .then((content) => {
        const data: unknown = JSON.parse(content);
        const parsed = parseSetup(data);
        if (!parsed) return toast('This file is not a property setup.', 'error');
        return confirmAction('Import this setup?', 'Personal tax, Property investment, and Finance calculators share one setup. Importing replaces all of it, your properties included. Export your setup first to keep a copy.', 'Import').then((confirmed) => {
          if (confirmed) replaceSetup(parsed, 'Setup imported');
        });
      })
      .catch((error: unknown) => {
        console.error('Property setup import failed', error);
        toast('This file is not a property setup.', 'error');
      });
  });

  const reset = async (): Promise<void> => {
    const confirmed = await confirmAction(
      'Reset the setup?',
      'Personal tax, Property investment, and Finance calculators share one setup. All of it goes back to the example figures, and your properties are replaced by the example property. Export your setup first to keep a copy.',
      'Reset',
    );
    if (confirmed) replaceSetup(exampleSetup(), 'Setup reset to the example figures');
  };

  renderForm();
  refresh();
  replaceChildren(container, [
    guideBox,
    el('section', { class: 'card prop-section prop-preview' }, [
      el('div', { class: 'prop-section-head' }, [
        el('h2', { class: 'section-title', text: 'Your results' }),
        el('p', { class: 'muted small', text: 'Follow the steps below. Every tab recalculates as you type. Your figures stay on this device.' }),
      ]),
      previewBox,
      el('div', { class: 'row prop-toolbar' }, [
        button({ label: 'Export', icon: 'download', onClick: exportSetup }),
        canEdit && button({ label: 'Import', icon: 'upload', onClick: () => importInput.click() }),
        canEdit && button({ label: 'Reset to the example', icon: 'refresh', variant: 'ghost', onClick: () => void reset() }),
        importInput,
        store.status,
      ]),
    ]),
    form,
  ]);
  const target = focus ? form.querySelector<HTMLElement>(`[data-section="${focus}"]`) : null;
  if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
}
