import { el, replaceChildren } from '../../core/dom';
import { button, confirmAction, downloadBlob } from '../../core/ui';
import { pickProperty, pickYear, type PropertyContext } from './context';
import { monthCashFlow, monthDeductions, monthIncome, monthlyTax, rentalYear, round2, taxYearDates, type MonthRow, type MonthlyTax, type RentalYear } from './calc';
import { clearMonth, formatRand, recordEntry } from './data';
import { LEDGER_LABELS } from './fields';
import { numberInput } from './inputs';
import { collapsible, dataTable, notice, picker, section, stats, yearChoices } from './parts';
import { LEDGER_ITEMS, type LedgerItem, type PropertySetup } from './types';

// Rarely used columns stay hidden until you ask for them. Their estimates still count.
const EXTRA_ITEMS: readonly LedgerItem[] = ['otherIncome', 'otherDeductible', 'improvements'];

const plain = (amount: number): string => round2(amount).toFixed(2);

function csv(year: RentalYear, tax: MonthlyTax): string {
  // The tax columns are for all the properties you own, as the tax is, so they sit beside that total cash flow.
  const header = ['Month', ...LEDGER_ITEMS.map((item) => LEDGER_LABELS[item]), 'Cash flow', 'Cash flow (all properties you own)', 'Tax to set aside', 'Pay to SARS', 'Left after tax (all properties you own)'];
  const rows = year.months.map((month, offset) => {
    const taxMonth = tax.months[offset];
    return [month.label, ...LEDGER_ITEMS.map((item) => plain(month.figures[item])), plain(monthCashFlow(month.figures)), plain(taxMonth?.cashFlow ?? 0), plain(taxMonth?.setAside ?? 0), plain(taxMonth?.payToSars ?? 0), plain(taxMonth?.leftAfterTax ?? 0)];
  });
  const total = ['Total', ...LEDGER_ITEMS.map((item) => plain(year.totals[item])), plain(year.cash), plain(tax.year.portfolio.cash), plain(tax.setAsideTotal), plain(tax.paidInYear), plain(round2(tax.year.portfolio.cash - tax.setAsideTotal))];
  return [header, ...rows, total].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n');
}

export function taxTable(setup: PropertySetup, plan: MonthlyTax): HTMLElement[] {
  const end = plan.year.taxYear;
  const dates = taxYearDates(setup, end);
  const rows = plan.months.map((month) => [
    month.label,
    formatRand(month.cashFlow),
    formatRand(month.paye),
    formatRand(month.setAside),
    month.payToSars > 0 ? formatRand(month.payToSars) : '',
    formatRand(month.saved),
    formatRand(month.leftAfterTax),
  ]);
  const owes = plan.year.balance >= 0;
  const after = owes
    ? plan.dueAfterYear > 0
      ? `After ${dates.end}: pay SARS ${formatRand(plan.dueAfterYear)} from your tax savings when it sends your assessment (ITA34).`
      : 'You pay the tax on your rent in the year with the two IRP6 payments.'
    : `SARS owes you a refund of about ${formatRand(-plan.year.balance)} after your assessment, because the rental runs at a loss.`;
  return [
    stats([
      { label: 'Tax on your rent this year', value: formatRand(plan.setAsideTotal) },
      { label: 'Set aside each month', value: formatRand(plan.months[0]?.setAside ?? 0) },
      { label: 'Provisional taxpayer', value: plan.year.provisional ? 'Yes' : 'No', tone: plan.year.provisional ? 'warn' : 'ok' },
      { label: 'PAYE from your salary', value: formatRand(plan.year.slip.monthlyPaye) },
    ]),
    dataTable(
      'Tax for each month',
      [
        { label: 'Month' },
        { label: 'Cash flow', numeric: true },
        { label: 'PAYE (your employer pays)', numeric: true },
        { label: 'Tax to set aside', numeric: true },
        { label: 'Pay to SARS', numeric: true },
        { label: 'Tax savings balance', numeric: true },
        { label: 'Left after tax', numeric: true },
      ],
      rows,
    ),
    notice(owes ? 'info' : 'ok', after),
    plan.year.provisional
      ? notice('warn', `You are a provisional taxpayer this year. Submit an IRP6 and pay by ${dates.firstIrp6} and by ${dates.secondIrp6}.`)
      : notice('info', 'Your employer deducts PAYE from your salary only. The tax on your rent is not in your PAYE, so move the "Tax to set aside" amount to a separate savings account on salary day.'),
  ];
}

// Record the amounts from your statements month by month. Empty cells use the Setup estimate.
export function mountIncome(container: HTMLElement, context: PropertyContext, propertyId: string | undefined, yearValue: string | undefined): void {
  const { setup, ledgerStore: store, canEdit } = context;
  const property = pickProperty(setup, propertyId, 'owned');
  if (!property) return;
  const taxYearEnd = pickYear(context, yearValue);
  const summary = el('div');
  const taxBox = el('div', { class: 'stack' });
  const cashCells: HTMLElement[] = [];
  const totalCells = new Map<LedgerItem | 'cash', HTMLElement>();
  const inputs = new Map<string, HTMLInputElement>();
  const year = (): RentalYear => rentalYear(setup, property, taxYearEnd, store.get());
  let showAll = false;

  const refresh = (): void => {
    const current = year();
    current.months.forEach((month, offset) => {
      const cell = cashCells[offset];
      if (cell) cell.textContent = formatRand(monthCashFlow(month.figures));
    });
    for (const item of LEDGER_ITEMS) {
      const cell = totalCells.get(item);
      if (cell) cell.textContent = formatRand(current.totals[item]);
    }
    const cashTotal = totalCells.get('cash');
    if (cashTotal) cashTotal.textContent = formatRand(current.cash);
    const variance = round2(current.profit - (monthIncome(current.estimate) - monthDeductions(current.estimate)));
    replaceChildren(summary, [
      stats([
        { label: 'Months recorded', value: `${current.recordedMonths} / 12` },
        { label: 'Money in', value: formatRand(current.income) },
        { label: 'Tax-deductible costs', value: formatRand(current.deductions) },
        { label: 'Rental profit', value: formatRand(current.profit), tone: current.profit >= 0 ? undefined : 'info' },
        { label: 'Cash flow for the year', value: formatRand(current.cash), tone: current.cash >= 0 ? 'ok' : 'warn' },
        { label: 'Average cash flow / month', value: formatRand(current.cashMonth), tone: current.cashMonth >= 0 ? 'ok' : 'warn' },
        { label: 'Profit against the estimate', value: formatRand(variance), tone: variance >= 0 ? 'ok' : 'warn' },
      ]),
    ]);
    replaceChildren(taxBox, taxTable(setup, monthlyTax(setup, taxYearEnd, store.get())));
  };

  const record = (offset: number, item: LedgerItem, amount: number | null): void => {
    store.set(recordEntry(store.get(), { propertyId: property.id, taxYear: taxYearEnd, month: offset, item }, amount));
    inputs.get(`${offset}:${item}`)?.classList.toggle('is-recorded', amount !== null);
    refresh();
  };

  const setRow = (month: MonthRow, values: Partial<Record<LedgerItem, number>>): void => {
    let ledger = clearMonth(store.get(), property.id, taxYearEnd, month.offset);
    for (const item of LEDGER_ITEMS) {
      const value = values[item];
      if (value !== undefined) ledger = recordEntry(ledger, { propertyId: property.id, taxYear: taxYearEnd, month: month.offset, item }, value);
      const input = inputs.get(`${month.offset}:${item}`);
      if (input) {
        input.value = value === undefined ? '' : String(value);
        input.classList.toggle('is-recorded', value !== undefined);
      }
    }
    store.set(ledger);
    refresh();
  };

  const extraClass = (item: LedgerItem): string | undefined => (EXTRA_ITEMS.includes(item) ? 'prop-extra-col' : undefined);

  const row = (month: MonthRow): HTMLTableRowElement => {
    const cash = el('td', { class: 'prop-num mono' });
    cashCells.push(cash);
    return el('tr', {}, [
      el('th', { attrs: { scope: 'row' }, text: month.label }),
      ...LEDGER_ITEMS.map((item) => {
        const recorded = month.recorded[item];
        const input = numberInput({
          value: recorded ?? null,
          label: `${LEDGER_LABELS[item]}, ${month.label}`,
          step: 0.01,
          disabled: !canEdit,
          placeholder: plain(month.estimate[item]),
          allowEmpty: true,
          onValue: (value) => record(month.offset, item, value),
        });
        input.classList.toggle('is-recorded', recorded !== undefined);
        inputs.set(`${month.offset}:${item}`, input);
        return el('td', { class: extraClass(item) }, [input]);
      }),
      cash,
      el('td', {}, [
        canEdit &&
          el('div', { class: 'prop-row-actions' }, [
            button({ label: `Use the estimates for ${month.label}`, icon: 'check', iconOnly: true, variant: 'ghost', onClick: () => setRow(month, month.estimate) }),
            button({ label: `Clear ${month.label}`, icon: 'trash', iconOnly: true, variant: 'ghost', onClick: () => setRow(month, {}) }),
          ]),
      ]),
    ]);
  };

  const current = year();
  const footerCell = (key: LedgerItem | 'cash'): HTMLTableCellElement => {
    const cell = el('td', { class: `prop-num mono${key !== 'cash' && EXTRA_ITEMS.includes(key) ? ' prop-extra-col' : ''}` });
    totalCells.set(key, cell);
    return cell;
  };
  const tableElement = el('table', { class: 'data-table prop-table prop-tracker-table' }, [
    el('caption', { class: 'visually-hidden', text: `Income and expenses of ${property.name} for the ${taxYearEnd} tax year` }),
    el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Month', attrs: { scope: 'col' } }),
        ...LEDGER_ITEMS.map((item) => el('th', { class: `prop-num${extraClass(item) ? ' prop-extra-col' : ''}`, text: LEDGER_LABELS[item], attrs: { scope: 'col' } })),
        el('th', { class: 'prop-num', text: 'Cash flow', attrs: { scope: 'col' } }),
        el('th', { text: '', attrs: { scope: 'col', 'aria-label': 'Actions' } }),
      ]),
    ]),
    el('tbody', {}, current.months.map(row)),
    el('tfoot', {}, [
      el('tr', {}, [el('th', { text: 'Total', attrs: { scope: 'row' } }), ...LEDGER_ITEMS.map((item) => footerCell(item)), footerCell('cash'), el('td')]),
      el('tr', { class: 'prop-budget' }, [
        el('th', { text: 'Estimate', attrs: { scope: 'row' } }),
        ...LEDGER_ITEMS.map((item) => el('td', { class: `prop-num mono${extraClass(item) ? ' prop-extra-col' : ''}`, text: formatRand(current.estimate[item]) })),
        el('td', { class: 'prop-num mono', text: formatRand(monthCashFlow(current.estimate)) }),
        el('td'),
      ]),
    ]),
  ]);
  const table = el('div', { class: 'prop-table-wrap prop-hide-extra' }, [tableElement]);
  const toggle = button({
    label: 'Show more columns',
    icon: 'plus',
    variant: 'ghost',
    onClick: () => {
      showAll = !showAll;
      table.classList.toggle('prop-hide-extra', !showAll);
      const text = toggle.querySelector('span');
      if (text) text.textContent = showAll ? 'Show fewer columns' : 'Show more columns';
    },
  });

  const clearYear = async (): Promise<void> => {
    const confirmed = await confirmAction('Clear this tax year?', `All recorded amounts of ${property.name} for the ${taxYearEnd} tax year are removed. The estimates stay.`, 'Clear');
    if (confirmed) for (const month of year().months) setRow(month, {});
  };

  refresh();
  replaceChildren(container, [
    el('div', { class: 'prop-picker' }, [
      picker('Property', setup.properties.map((item) => ({ value: item.id, label: `${item.name}${item.status === 'owned' ? '' : ' (considering)'}` })), property.id, (id) => context.navigate(`income/${id}/${taxYearEnd}`)),
      picker('Tax year', yearChoices(context.years, context.current), String(taxYearEnd), (value) => context.navigate(`income/${property.id}/${value}`)),
      el('div', { class: 'row' }, [
        button({ label: 'Download CSV', icon: 'download', onClick: () => downloadBlob(new Blob([csv(year(), monthlyTax(setup, taxYearEnd, store.get()))], { type: 'text/csv' }), `income-expenses-${property.name.replaceAll(/[^A-Za-z0-9]+/g, '-')}-${taxYearEnd}.csv`) }),
        canEdit && button({ label: 'Clear the year', icon: 'trash', variant: 'ghost', onClick: () => void clearYear() }),
        store.status,
      ]),
    ]),
    section(`${property.name}: ${taxYearEnd} tax year`, property.status === 'owned' ? 'What you record here replaces the estimates on every tab.' : 'You are considering this property, so it is not in your tax yet.', [summary]),
    section('Month by month', 'Type the amount from your bank, levy, municipal, or agent statement. An empty cell uses the estimate in grey. The tick copies the estimates into a month; the bin clears it.', [
      table,
      el('div', { class: 'row' }, [toggle]),
    ]),
    collapsible('How to pay the tax on your rent', 'For all the properties you own: the tax for each month, when to pay SARS, and what is left for you.', [taxBox], true),
  ]);
}
