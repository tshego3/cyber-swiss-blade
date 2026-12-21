import { el, type Child } from '../../core/dom';
import { bandRows, cashFlow, grossYield, ownedProperties, position, primeRate, projection, purchase, rentalYear, round2, taxYear, taxYearDates, yieldSteps } from './calc';
import { pickProperty, type PropertyContext } from './context';
import { formatPercent, formatRand } from './data';
import { collapsible, dataTable, ledger, money, notice, picker, section, stats, type Tone } from './parts';
import { dealAnalysis } from './tools';
import type { PropertyProfile, PropertySetup } from './types';

const percentOf = (part: number, whole: number): number => (whole > 0 ? (part / whole) * 100 : 0);

function bandLabel(from: number, to: number | null): string {
  return to === null ? `Above ${formatRand(from)}` : `${formatRand(from)} to ${formatRand(to)}`;
}

function status(met: boolean): string {
  return met ? 'Meets the target' : 'Check this';
}

export const irrText = (irr: number | null): string => (irr === null ? 'No return' : formatPercent(irr, 1));

export function propertyChoices(setup: PropertySetup): readonly { readonly value: string; readonly label: string }[] {
  return setup.properties.map((item) => ({ value: item.id, label: `${item.name}${item.status === 'owned' ? '' : ' (considering)'}` }));
}

export function summaryView(context: PropertyContext): Child[] {
  const { setup, current } = context;
  const book = context.ledgerStore.get();
  const owned = ownedProperties(setup);
  const considering = setup.properties.filter((property) => property.status === 'considering');
  const year = taxYear(setup, current, book);
  const rows = projection(setup, current, setup.projectionYears, book);
  const dates = taxYearDates(setup, current);
  const savings = round2(year.monthlySavings);
  const netMonthly = round2(year.portfolio.cashMonth - savings);
  const positions = owned.map((property) => position(setup, property, current));
  const value = positions.reduce((sum, item) => sum + item.value, 0);
  const owing = positions.reduce((sum, item) => sum + item.balance, 0);
  const instalments = owned.reduce((sum, property) => sum + purchase(setup, property).instalment, 0);
  const rent = year.portfolio.rentals.reduce((sum, rental) => sum + rental.rent, 0);
  const gross = setup.monthlySalary + setup.otherMonthlyTaxable;
  const toSalary = percentOf(instalments, gross);
  const dscr = instalments > 0 ? rent / instalments : 0;
  const firstPositive = rows.find((row) => row.tax.portfolio.cashMonth > 0);
  const firstProvisional = rows.find((row) => row.tax.provisional);
  const notes: HTMLElement[] = [];
  if (owned.length === 0) notes.push(notice('info', 'You do not own a property yet. Set a property to "I own it" in Setup when you buy it.'));
  if (year.portfolio.recordedMonths > 0) notes.push(notice('info', `${year.portfolio.recordedMonths} property ${year.portfolio.recordedMonths === 1 ? 'month comes' : 'months come'} from your Income & expenses. The rest are estimates.`));
  if (owned.length > 0 && year.portfolio.cashMonth < 0) notes.push(notice('warn', `Your properties cost you ${formatRand(-year.portfolio.cashMonth)} a month on average this tax year. Your salary pays it, together with the tax savings.`));
  if (owned.length > 0 && year.portfolio.cashMonth < 0 && firstPositive) notes.push(notice('ok', `The cash flow becomes positive in the ${firstPositive.year} tax year: ${formatRand(firstPositive.tax.portfolio.cashMonth)} a month.`));
  if (firstProvisional) notes.push(notice('warn', `You are a provisional taxpayer from the ${firstProvisional.year} tax year. Register on eFiling before ${taxYearDates(setup, firstProvisional.year).firstIrp6}.`));
  if (year.portfolio.profit < 0) notes.push(notice('info', `Your rentals run at a loss of ${formatRand(-year.portfolio.profit)} this tax year. SARS sets it off against your salary, so you get a refund on assessment.`));
  if (year.ringFenceRisk) notes.push(notice('bad', 'Your income is in the top tax band and the rentals run at a loss. SARS can ring-fence the loss. Ask a registered tax practitioner.'));
  if (toSalary > setup.maxInstalmentToIncome) notes.push(notice('warn', `Your bonds take ${formatPercent(toSalary, 1)} of your gross salary, above the bank limit of ${formatPercent(setup.maxInstalmentToIncome, 0)}. A bank is unlikely to lend you more.`));

  return [
    section(`Your portfolio in the ${current} tax year`, `${dates.start} to ${dates.end}.`, [
      stats([
        { label: 'Properties you own', value: String(owned.length) },
        { label: 'Value', value: formatRand(value) },
        { label: 'Bonds owed', value: formatRand(owing) },
        { label: 'Equity', value: formatRand(value - owing), tone: 'ok' },
        { label: 'Cash flow / month', value: formatRand(year.portfolio.cashMonth), tone: year.portfolio.cashMonth >= 0 ? 'ok' : 'warn' },
        { label: 'Tax savings / month', value: formatRand(savings) },
        { label: 'Net effect on salary / month', value: formatRand(netMonthly), tone: netMonthly >= 0 ? 'ok' : 'warn' },
      ]),
    ]),
    section('Advisor notes', 'Calculated from your Setup and your Income & expenses. Speak to a registered tax practitioner before you make an investment decision.', [el('div', { class: 'stack' }, notes)]),
    owned.length > 0
      ? section('Each property', `The ${current} tax year.`, [
          dataTable(
            'Properties',
            [{ label: 'Property' }, { label: 'Rent / month', numeric: true }, { label: 'Cash flow / month', numeric: true }, { label: 'Rental profit', numeric: true }, { label: 'Value', numeric: true }, { label: 'Bond owed', numeric: true }, { label: 'Gross yield', numeric: true }],
            year.portfolio.rentals.map((rental) => {
              const held = position(setup, rental.property, current);
              return [rental.property.name, formatRand(rental.rent), formatRand(rental.cashMonth), formatRand(rental.profit), formatRand(held.value), formatRand(held.balance), formatPercent(grossYield(rental.rent * 12, held.value))];
            }),
          ),
        ])
      : null,
    considering.length > 0
      ? section('Properties you are considering', `Held for ${setup.holdYears} years and sold, after tax. Open the deal analyser on the Calculators tab for the detail.`, [
          dataTable(
            'Deals',
            [{ label: 'Property' }, { label: 'Cash in', numeric: true }, { label: 'After-tax cash / month', numeric: true }, { label: 'Return a year', numeric: true }, { label: 'Highest offer', numeric: true }],
            considering.map((property) => {
              const deal = dealAnalysis(setup, property, book);
              return [property.name, formatRand(deal.cashUpfront), formatRand(deal.firstYearMonthly), irrText(deal.irr), formatRand(deal.maxOfferForCashFlow)];
            }),
          ),
        ])
      : null,
    owned.length > 0
      ? collapsible('Key figures to monitor', 'Your figures against the targets in Setup.', [
          dataTable(
            'Key figures',
            [{ label: 'Figure' }, { label: 'Yours', numeric: true }, { label: 'Target' }, { label: 'Status' }],
            [
              ['Bond instalments / gross salary', formatPercent(toSalary), `${formatPercent(setup.maxInstalmentToIncome)} or less`, status(toSalary <= setup.maxInstalmentToIncome)],
              ['Rent / bond instalments (DSCR)', dscr.toFixed(2), `${setup.targetDscr.toFixed(2)} or more`, status(dscr >= setup.targetDscr)],
              ['Rental profit for the provisional test', formatRand(Math.max(0, year.portfolio.profit) + year.interest), `${formatRand(setup.provisionalThreshold)} or less`, year.provisional ? 'Register for provisional tax' : 'Not provisional'],
            ],
          ),
        ])
      : null,
  ];
}

function purchaseSections(setup: PropertySetup, property: PropertyProfile): Child[] {
  const bought = purchase(setup, property);
  const priceLines = [
    money('Selling price', bought.sellingPrice),
    money(`Developer incentive (${formatPercent(property.incentivePercent)})`, -bought.incentive),
    money('Purchase price', bought.price, 'total'),
    property.sellerVatRegistered
      ? money(`VAT included in the price (${formatPercent(setup.vatPercent, 0)})`, bought.vatIncluded, 'sub', 'A VAT-registered seller: no transfer duty')
      : money('Transfer duty', bought.transferDuty, 'normal', 'A resale property: the SARS transfer duty table'),
    money(`Deposit (${formatPercent(property.depositPercent)})`, -bought.deposit),
    money('Bond amount', bought.bond, 'total'),
  ];
  const upfrontLines = [
    money('Reservation fee', property.reservationFee, 'normal', 'Part of the deposit. Paid when you sign.'),
    money('Balance of the deposit', bought.depositBalanceDue, 'normal', 'Due by the date in the sale agreement'),
    money('Transfer duty', bought.transferDuty),
    money(property.developerPaysFees ? 'Attorney and Deeds Office fees (the developer pays)' : 'Attorney and Deeds Office fees', bought.feesPaidByYou),
    money('Cash that you need upfront', bought.cashUpfront, 'total'),
    property.developerPaysFees ? money('Saving: fees that the developer pays', bought.fees, 'sub', 'Keep this amount as a reserve') : null,
  ].filter((line) => line !== null);
  return [
    section(`Buying ${property.name}`, `Bond rate: prime ${formatPercent(primeRate(setup))} ${property.primeMargin < 0 ? 'less' : 'plus'} ${formatPercent(Math.abs(property.primeMargin))} = ${formatPercent(bought.rate)}. It moves with the repo rate.`, [
      stats([
        { label: 'Purchase price', value: formatRand(bought.price) },
        { label: 'Bond amount', value: formatRand(bought.bond) },
        { label: 'Instalment', value: formatRand(bought.instalment) },
        { label: 'Cash upfront', value: formatRand(bought.cashUpfront) },
        { label: 'Monthly cost', value: formatRand(bought.monthlyCost) },
      ]),
    ]),
    collapsible('Price and bond', 'From the selling price to the bond amount.', [ledger('Price and bond', priceLines)]),
    collapsible('Cash before registration', 'The deposit, duty, and fees.', [ledger('Cash upfront', upfrontLines)]),
    collapsible('Monthly cost', 'Bond cover is a cash cost. It is usually not a tax deduction.', [
      ledger('Monthly cost', [
        money(`Bond instalment (${formatPercent(bought.rate)}, ${property.bondTermMonths} months)`, bought.instalment),
        money('Levies', property.levies),
        money('Rates and taxes', property.rates),
        money('Bond cover', property.bondCover),
        money('Contents insurance', property.contentsInsurance),
        money('Total monthly cost', bought.monthlyCost, 'total'),
        money('Total annual cost', bought.annualCost, 'sub'),
      ]),
    ]),
    collapsible('Transfer duty table', 'For a resale property or a seller who is not VAT-registered. The base amounts come from the bands in Setup.', [
      dataTable(
        'Transfer duty',
        [{ label: 'Property value' }, { label: 'Base', numeric: true }, { label: 'Rate above the start', numeric: true }],
        bandRows(setup.transferDutyBands).map((row) => [bandLabel(row.from, row.to), formatRand(row.base), formatPercent(row.rate, 0)]),
      ),
    ]),
  ];
}

function rentSections(setup: PropertySetup, property: PropertyProfile, year: number): Child[] {
  const bought = purchase(setup, property);
  const rental = rentalYear(setup, property, year);
  const rent = round2(rental.rent);
  // The rent and the costs of the same year, so the costs grow with the rent.
  const cost = rental.monthlyCost;
  const scenarios = [
    { label: `With a letting agent (${formatPercent(property.agentFeePercent, 1)} + VAT)`, flow: cashFlow(setup, property, rent, property.agentFeePercent, cost) },
    { label: 'You manage it yourself', flow: cashFlow(setup, property, rent, 0, cost) },
    { label: `Rent ${formatPercent(setup.rentEscalation, 0)} higher, with the agent`, flow: cashFlow(setup, property, round2(rent * (1 + setup.rentEscalation / 100)), property.agentFeePercent, cost) },
  ];
  const fee = (amount: number): number => round2(amount * (1 + setup.vatPercent / 100));
  const tone = (amount: number): Tone => (amount >= 0 ? 'ok' : 'warn');
  const first = scenarios[0]?.flow;
  return [
    section(`Rent and cash flow in the ${year} tax year`, 'Cash flow is not rental profit: the capital part of the bond and the bond cover are cash costs, but not tax deductions.', [
      dataTable(
        'Cash flow scenarios',
        [{ label: 'Scenario' }, { label: 'Rent', numeric: true }, { label: 'Agent fee', numeric: true }, { label: 'Costs', numeric: true }, { label: 'Cash flow', numeric: true }, { label: 'Break-even rent', numeric: true }],
        scenarios.map(({ label, flow }) => [label, formatRand(flow.rent), formatRand(-flow.agentFee), formatRand(-flow.cost), formatRand(flow.cashFlow), formatRand(flow.breakEvenRent)]),
      ),
      first ? notice(tone(first.cashFlow), first.cashFlow >= 0 ? `With the agent, the property pays you ${formatRand(first.cashFlow)} a month before tax.` : `With the agent, the property costs you ${formatRand(-first.cashFlow)} a month before tax.`) : null,
    ]),
    collapsible('Rental yield', `Gross yield = annual rent / purchase price. Look for ${formatPercent(setup.targetYieldMin)} to ${formatPercent(setup.targetYieldMax)}.`, [
      dataTable(
        'Rent at a target yield',
        [{ label: 'Gross yield' }, { label: 'Annual rent', numeric: true }, { label: 'Monthly rent', numeric: true }],
        [
          ...yieldSteps(setup.targetYieldMin, setup.targetYieldMax).map((target) => [formatPercent(target), formatRand((bought.price * target) / 100), formatRand((bought.price * target) / 100 / 12)]),
          [`Your rent: ${formatPercent(grossYield(property.monthlyRent * 12, bought.price))}`, formatRand(property.monthlyRent * 12), formatRand(property.monthlyRent)],
        ],
      ),
    ]),
    collapsible('Letting agent fees and tenant deposit', 'You are not VAT-registered, so the VAT is part of your cost. You can deduct the full fee. The deposit is not your income while you keep it for the tenant.', [
      ledger('Agent fees', [
        money(`Placement fee (${setup.placementFeeMonths} x the rent + VAT, once)`, fee(rent * setup.placementFeeMonths)),
        money(`Monthly management fee (${formatPercent(property.agentFeePercent, 1)} + VAT)`, fee((rent * property.agentFeePercent) / 100)),
        money(`Lease renewal fee (${setup.renewalFeeMonths} x the rent + VAT)`, fee(rent * setup.renewalFeeMonths)),
        money(`Tenant deposit (${setup.leaseDepositMonths} x the rent)`, rent * setup.leaseDepositMonths),
        money(`Common maximum deposit (${setup.leaseDepositMaxMonths} x the rent)`, rent * setup.leaseDepositMaxMonths),
      ]),
    ]),
  ];
}

export function propertyView(context: PropertyContext, propertyId: string | undefined): Child[] {
  const property = pickProperty(context.setup, propertyId);
  if (!property) return [];
  return [
    el('div', { class: 'prop-picker' }, [picker('Property', propertyChoices(context.setup), property.id, (id) => context.navigate(`property/${id}`))]),
    ...purchaseSections(context.setup, property),
    ...rentSections(context.setup, property, context.current),
  ];
}
