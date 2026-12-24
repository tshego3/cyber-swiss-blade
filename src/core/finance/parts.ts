import { el, type Child } from '../dom';
import { icon } from '../icons';
import { field, moduleHeader } from '../ui';
import { formatRand } from './data';
import { GLOSSARY, type GlossaryKey } from './glossary';
import type { PropertySetup } from './types';

export interface FinanceTab {
  readonly id: string;
  readonly label: string;
}

export interface FinancePage {
  readonly moduleId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly tabs: readonly FinanceTab[];
}

export function financeHeader(page: FinancePage, active: string): HTMLElement {
  return moduleHeader(
    { title: page.title, subtitle: page.subtitle },
    `${page.title} sections`,
    page.tabs.map((tab) => ({ label: tab.label, href: `#/${page.moduleId}/${tab.id}`, active: tab.id === active })),
  );
}

// A link to another page, in this module or another Finance module.
export function link(label: string, href: string): HTMLAnchorElement {
  return el('a', { class: 'prop-link', text: label, attrs: { href } });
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

// Labels that get a "?" button. The first pattern that matches wins; null means no help for that label.
const HELP_PATTERNS: readonly (readonly [RegExp, GlossaryKey | null])[] = [
  [/tenant deposit|maximum deposit/i, null],
  [/bond interest|interest part/i, 'bondInterest'],
  [/bond capital|capital part|capital repaid/i, 'bondCapital'],
  [/bonds? owed|bond still owed|bond balance/i, 'bondBalance'],
  [/bond cover/i, 'bondCover'],
  [/equity/i, 'equity'],
  [/net effect/i, 'netEffect'],
  [/cash flow/i, 'cashFlow'],
  [/rental profit|rental loss|rental income for your tax/i, 'rentalProfit'],
  [/tax savings|set aside/i, 'taxSavings'],
  [/marginal/i, 'marginalRate'],
  [/basic amount/i, 'basicAmount'],
  [/irp6/i, 'irp6'],
  [/provisional/i, 'provisional'],
  [/ita34/i, 'ita34'],
  [/irp5/i, 'irp5'],
  [/itr12|tax return/i, 'itr12'],
  [/paye|pay as you earn/i, 'paye'],
  [/gross yield/i, 'grossYield'],
  [/dscr/i, 'dscr'],
  [/irr|return a year/i, 'irr'],
  [/npv|value today/i, 'npv'],
  [/capital gains/i, 'cgt'],
  [/levies/i, 'levies'],
  [/rates and taxes/i, 'rates'],
  [/agent fee|letting agent/i, 'agentFee'],
  [/transfer duty/i, 'transferDuty'],
  [/deposit/i, 'deposit'],
  [/instalment/i, 'bondInstalment'],
  [/prime/i, 'prime'],
  [/repo rate/i, 'repo'],
  [/fringe/i, 'fringeBenefit'],
  [/company contributions/i, 'companyContribution'],
  // Before "so far" and each other: "Annual repairs (not improvements)", "Improvements so far".
  [/repairs/i, 'repairs'],
  [/improvements/i, 'improvements'],
  [/so far|year to date/i, 'payslipYtd'],
  [/uif/i, 'uif'],
  [/medical tax credit/i, 'medicalCredit'],
  [/retirement deduction/i, 'retirementDeduction'],
  [/empty months/i, 'vacancy'],
  [/refinance|release equity/i, 'refinance'],
  [/access bond/i, 'accessBond'],
  [/insurance/i, 'insurance'],
];

export function helpFor(label: string): GlossaryKey | null {
  return HELP_PATTERNS.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}

// A small "?" button that opens the plain-language meaning of a term.
export function help(key: GlossaryKey): HTMLElement {
  const entry = GLOSSARY[key];
  const id = `help-${crypto.randomUUID()}`;
  return el('span', { class: 'prop-help-wrap' }, [
    el('button', { class: 'prop-help', attrs: { type: 'button', popovertarget: id, 'aria-label': `What is ${entry.term}?`, title: `What is ${entry.term}?` } }, ['?']),
    el('div', { class: 'prop-help-pop', attrs: { id, popover: 'auto', role: 'note' } }, [el('strong', { text: entry.term }), el('p', { text: entry.text })]),
  ]);
}

// The label, with a "?" when it names a term. "seen" keeps one "?" for each term in a table.
export function withHelp(label: string, seen?: Set<GlossaryKey>): Child[] {
  const key = helpFor(label);
  if (!key || seen?.has(key)) return [label];
  seen?.add(key);
  return [label, help(key)];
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
  const seen = new Set<GlossaryKey>();
  return el('table', { class: 'prop-ledger' }, [
    el('caption', { class: 'visually-hidden', text: caption }),
    el(
      'tbody',
      {},
      lines.map((line) =>
        el('tr', { class: `prop-line prop-line-${line.kind ?? 'normal'}` }, [
          el('th', { attrs: { scope: 'row' } }, [el('span', {}, withHelp(line.label, seen)), line.note && el('span', { class: 'cell-meta', text: line.note })]),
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
      el('thead', {}, [el('tr', {}, columns.map((column) => el('th', { class: column.numeric ? 'prop-num' : undefined, attrs: { scope: 'col' } }, withHelp(column.label))))]),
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
    items.map((item) => el('div', { class: 'stat', attrs: { 'data-tone': item.tone } }, [el('dt', {}, withHelp(item.label)), el('dd', { class: 'mono', text: item.value })])),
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

export const irrText = (irr: number | null): string => (irr === null ? 'No return' : `${irr.toFixed(1)}%`);

export function propertyChoices(setup: PropertySetup): readonly Choice[] {
  return setup.properties.map((item) => ({ value: item.id, label: `${item.name}${item.status === 'owned' ? '' : ' (considering)'}` }));
}
