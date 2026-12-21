import { el, type Child } from '../../core/dom';
import { icon } from '../../core/icons';
import { field, moduleHeader } from '../../core/ui';
import { formatRand } from './data';

export const PROPERTY_TABS = ['summary', 'income', 'property', 'tax', 'growth', 'calculators', 'setup'] as const;
export type PropertyTab = (typeof PROPERTY_TABS)[number];

const TAB_LABELS: Readonly<Record<PropertyTab, string>> = {
  summary: 'Summary',
  income: 'Income & expenses',
  property: 'Property',
  tax: 'Tax',
  growth: 'Growth',
  calculators: 'Calculators',
  setup: 'Setup',
};

export function isPropertyTab(value: string | undefined): value is PropertyTab {
  return (PROPERTY_TABS as readonly string[]).includes(value ?? '');
}

export function propertyHeader(active: PropertyTab, actions: readonly Child[]): HTMLElement {
  return moduleHeader(
    { title: 'Property investment', subtitle: 'A South African buy-to-let plan. Every figure comes from your setup.', actions },
    'Property investment sections',
    PROPERTY_TABS.map((tab) => ({ label: TAB_LABELS[tab], href: `#/property/${tab}`, active: tab === active })),
  );
}

export function section(title: string, intro: string, children: readonly Child[]): HTMLElement {
  return el('section', { class: 'card prop-section' }, [
    el('div', { class: 'prop-section-head' }, [el('h2', { class: 'section-title', text: title }), intro && el('p', { class: 'muted small', text: intro })]),
    ...children,
  ]);
}

// A section that starts closed, so the page shows the results first and the working on request.
export function collapsible(title: string, intro: string, children: readonly Child[], open = false): HTMLElement {
  return el('details', { class: 'card prop-section prop-collapsible', attrs: { open } }, [
    el('summary', { class: 'prop-summary' }, [el('h2', { class: 'section-title', text: title }), intro && el('span', { class: 'muted small', text: intro })]),
    ...children,
  ]);
}

export type LineKind = 'normal' | 'total' | 'sub';

export interface Line {
  readonly label: string;
  readonly value: string;
  readonly kind?: LineKind;
  readonly note?: string;
  readonly wrap?: boolean;
}

export function money(label: string, amount: number, kind: LineKind = 'normal', note?: string): Line {
  return { label, value: formatRand(amount), kind, note };
}

export function text(label: string, value: string, kind: LineKind = 'normal', note?: string): Line {
  return { label, value, kind, note, wrap: value.length > 16 };
}

// A two-column statement: label on the left, amount on the right, totals in bold.
export function ledger(caption: string, lines: readonly Line[]): HTMLTableElement {
  return el('table', { class: 'prop-ledger' }, [
    el('caption', { class: 'visually-hidden', text: caption }),
    el(
      'tbody',
      {},
      lines.map((line) =>
        el('tr', { class: `prop-line prop-line-${line.kind ?? 'normal'}` }, [
          el('th', { attrs: { scope: 'row' } }, [el('span', { text: line.label }), line.note && el('span', { class: 'cell-meta', text: line.note })]),
          el('td', { class: line.wrap ? 'prop-text' : 'mono', text: line.value }),
        ]),
      ),
    ),
  ]);
}

export interface Column {
  readonly label: string;
  readonly numeric?: boolean;
}

export function dataTable(caption: string, columns: readonly Column[], rows: readonly (readonly string[])[]): HTMLElement {
  return el('div', { class: 'prop-table-wrap' }, [
    el('table', { class: 'data-table prop-table' }, [
      el('caption', { class: 'visually-hidden', text: caption }),
      el('thead', {}, [el('tr', {}, columns.map((column) => el('th', { class: column.numeric ? 'prop-num' : undefined, text: column.label, attrs: { scope: 'col' } })))]),
      el(
        'tbody',
        {},
        rows.map((row) => el('tr', {}, row.map((cell, index) => el('td', { class: columns[index]?.numeric ? 'prop-num mono' : undefined, text: cell })))),
      ),
    ]),
  ]);
}

export interface Stat {
  readonly label: string;
  readonly value: string;
  readonly tone?: Tone;
}

export function stats(items: readonly Stat[]): HTMLElement {
  return el(
    'dl',
    { class: 'stats prop-stats' },
    items.map((item) => el('div', { class: 'stat', attrs: { 'data-tone': item.tone } }, [el('dt', { text: item.label }), el('dd', { class: 'mono', text: item.value })])),
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'info';

export function notice(tone: Tone, message: string): HTMLElement {
  const name = tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'alert';
  return el('p', { class: 'prop-notice', attrs: { 'data-tone': tone, role: tone === 'bad' ? 'alert' : undefined } }, [icon(name, 16), el('span', { text: message })]);
}

export function sign(amount: number): Tone {
  return amount >= 0 ? 'ok' : 'warn';
}

export interface Choice {
  readonly value: string;
  readonly label: string;
}

// A labelled drop-down that reports the chosen value.
export function picker(label: string, choices: readonly Choice[], selected: string, onPick: (value: string) => void, hint?: string): HTMLElement {
  const select = el(
    'select',
    { class: 'input' },
    choices.map((choice) => el('option', { text: choice.label, attrs: { value: choice.value, selected: choice.value === selected } })),
  );
  select.addEventListener('change', () => onPick(select.value));
  return field(label, select, hint);
}

export function yearChoices(years: readonly number[], current: number): readonly Choice[] {
  return years.map((year) => ({ value: String(year), label: `${year} tax year${year === current ? ' (now)' : ''}` }));
}
