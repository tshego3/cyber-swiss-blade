import { el } from '../dom';
import type { Autosave } from './autosave';
import { isFlag, type FlagField, type NumberField, type PropertyField } from './fields';
import { parseMonth } from './months';
import { help, helpFor } from './parts';
import { PROPERTY_STATUSES, type PropertyProfile, type PropertySetup, type PropertyStatus } from './types';

// A labelled control with a "?" when the label or its hint names a term from the glossary.
export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  const key = helpFor(label) ?? (hint ? helpFor(hint) : null);
  return el('div', { class: 'field' }, [
    el('span', { class: 'field-label' }, [el('label', { text: label, attrs: { for: controlId(control) } }), key && help(key)]),
    control,
    hint && el('span', { class: 'field-hint', text: hint }),
  ]);
}

function controlId(control: HTMLElement): string {
  if (!control.id) control.id = `prop-field-${crypto.randomUUID()}`;
  return control.id;
}

export interface NumberInputOptions {
  readonly value: number | null;
  readonly label: string;
  readonly step?: number;
  readonly disabled: boolean;
  readonly placeholder?: string;
  readonly allowEmpty?: boolean;
  readonly onValue: (value: number | null) => void;
}

// A number box that reports only valid numbers. With allowEmpty, clearing it reports null.
export function numberInput(options: NumberInputOptions): HTMLInputElement {
  const input = el('input', {
    class: 'input mono',
    attrs: {
      type: 'number',
      inputmode: 'decimal',
      step: options.step ?? 'any',
      value: options.value ?? undefined,
      placeholder: options.placeholder,
      'aria-label': options.label,
      disabled: options.disabled,
    },
  });
  input.addEventListener('input', () => {
    const empty = input.value.trim() === '';
    const parsed = empty ? Number.NaN : Number(input.value);
    const valid = Number.isFinite(parsed) || (empty && options.allowEmpty === true);
    input.setAttribute('aria-invalid', String(!valid));
    if (!valid) return;
    options.onValue(empty ? null : parsed);
  });
  return input;
}

// A Setup field bound to the saved setup. onChange runs after each valid edit.
export function setupField(item: NumberField | FlagField, store: Autosave<PropertySetup>, canEdit: boolean, onChange: () => void, defaults?: PropertySetup): HTMLElement {
  if (isFlag(item)) {
    const box = el('input', { attrs: { type: 'checkbox', checked: store.get()[item.flag], disabled: !canEdit } });
    box.addEventListener('change', () => {
      store.set({ ...store.get(), [item.flag]: box.checked });
      onChange();
    });
    const hint = defaults ? `${item.hint} Default: ${defaults[item.flag] ? 'on' : 'off'}.` : item.hint;
    return flagField(box, item.label, hint);
  }
  const input = numberInput({
    value: store.get()[item.key],
    label: item.label,
    step: item.step,
    disabled: !canEdit,
    onValue: (value) => {
      if (value === null) return;
      store.set({ ...store.get(), [item.key]: value });
      onChange();
    },
  });
  const fallback = defaults ? `Default: ${defaults[item.key].toLocaleString('en-US')}` : undefined;
  return field(item.label, input, [item.hint, fallback].filter(Boolean).join('. ') || undefined);
}

function flagField(box: HTMLInputElement, label: string, hint: string): HTMLElement {
  const key = helpFor(label) ?? helpFor(hint);
  return el('div', { class: 'prop-flag' }, [el('span', { class: 'row' }, [el('label', { class: 'check' }, [box, el('span', { text: label })]), key && help(key)]), el('span', { class: 'field-hint', text: hint })]);
}

export interface PropertyBinding {
  readonly get: () => PropertyProfile;
  readonly set: (next: PropertyProfile) => void;
}

const STATUS_LABELS: Readonly<Record<PropertyStatus, string>> = { owned: 'I own it', considering: 'I am considering it' };

function isStatus(value: string): value is PropertyStatus {
  return (PROPERTY_STATUSES as readonly string[]).includes(value);
}

export function propertyNameField(binding: PropertyBinding, canEdit: boolean, onChange: () => void): HTMLElement {
  const input = el('input', { class: 'input', attrs: { value: binding.get().name, maxlength: 60, disabled: !canEdit, 'aria-label': 'Property name' } });
  input.addEventListener('input', () => {
    binding.set({ ...binding.get(), name: input.value });
    onChange();
  });
  return field('Name', input, 'For example the street or the complex');
}

export function propertyStatusField(binding: PropertyBinding, canEdit: boolean, onChange: () => void): HTMLElement {
  const select = el(
    'select',
    { class: 'input', attrs: { disabled: !canEdit } },
    PROPERTY_STATUSES.map((status) => el('option', { text: STATUS_LABELS[status], attrs: { value: status, selected: status === binding.get().status } })),
  );
  select.addEventListener('change', () => {
    if (!isStatus(select.value)) return;
    binding.set({ ...binding.get(), status: select.value });
    onChange();
  });
  return field('Status', select, 'Only the properties you own count in your tax. Use the deal analyser for the others.');
}

// A property field bound to one property in the saved setup.
export function propertyField(item: PropertyField, binding: PropertyBinding, canEdit: boolean, onChange: () => void, defaults?: PropertyProfile): HTMLElement {
  if ('pflag' in item) {
    const box = el('input', { attrs: { type: 'checkbox', checked: binding.get()[item.pflag], disabled: !canEdit } });
    box.addEventListener('change', () => {
      binding.set({ ...binding.get(), [item.pflag]: box.checked });
      onChange();
    });
    const hint = defaults ? `${item.hint} Default: ${defaults[item.pflag] ? 'on' : 'off'}.` : item.hint;
    return flagField(box, item.label, hint);
  }
  if ('month' in item) {
    const input = el('input', { class: 'input mono', attrs: { type: 'month', value: binding.get()[item.month], placeholder: 'YYYY-MM', disabled: !canEdit, 'aria-label': item.label } });
    input.addEventListener('input', () => {
      const valid = parseMonth(input.value) !== null;
      input.setAttribute('aria-invalid', String(!valid));
      if (!valid) return;
      binding.set({ ...binding.get(), [item.month]: input.value });
      onChange();
    });
    return field(item.label, input, item.hint);
  }
  const input = numberInput({
    value: binding.get()[item.pkey],
    label: item.label,
    step: item.step,
    disabled: !canEdit,
    onValue: (value) => {
      if (value === null) return;
      binding.set({ ...binding.get(), [item.pkey]: value });
      onChange();
    },
  });
  const fallback = defaults ? `Default: ${defaults[item.pkey].toLocaleString('en-US')}` : undefined;
  return field(item.label, input, [item.hint, fallback].filter(Boolean).join('. ') || undefined);
}
