import { purchase } from '../../core/finance/calc';
import type { FinanceContext } from '../../core/finance/context';
import { formatPercent, formatRand } from '../../core/finance/data';
import { dataTable, irrText, ledger as statement, money, notice, stats, text } from '../../core/finance/parts';
import { affordability, dealAnalysis, payOffOrInvest, refinance, sale, stressTest } from '../../core/finance/tools';
import { monthsText, mountTools, type Tool } from '../../core/finance/tools-view';

// Decisions about your properties: buying, rate rises, the bond, refinancing, and selling.
const DECISIONS: readonly Tool[] = [
  {
    id: 'deal',
    kind: 'property',
    title: 'Should I buy? (deal analyser)',
    intro: 'Buy the property, hold it, and sell it: the cash you put in, the cash after tax each year, and the return on your cash. The tax is the extra tax this property adds to your income and your other properties.',
    prefer: 'considering',
    propertyInputs: ['sellingPrice', 'depositPercent', 'primeMargin', 'monthlyRent', 'vacancyMonths', 'levies', 'rates', 'agentFeePercent'],
    inputs: ['holdYears', 'targetReturn', 'propertyGrowth', 'rentEscalation', 'savingsRate'],
    render: ({ setup, property, ledger }) => {
      const deal = dealAnalysis(setup, property, ledger);
      const real = deal.irr === null ? null : ((1 + deal.irr / 100) / (1 + setup.inflationRate / 100) - 1) * 100;
      const meets = deal.irr !== null && deal.irr >= setup.targetReturn;
      return [
        stats([
          { label: 'Cash at purchase', value: formatRand(deal.cashUpfront) },
          { label: 'After-tax cash / month', value: formatRand(deal.firstYearMonthly), tone: deal.firstYearMonthly >= 0 ? 'ok' : 'warn' },
          { label: 'Return a year (IRR)', value: irrText(deal.irr), tone: meets ? 'ok' : 'warn' },
          { label: 'After inflation', value: irrText(real) },
          { label: 'Highest offer to break even', value: formatRand(deal.maxOfferForCashFlow) },
          { label: `Price for a ${formatPercent(setup.targetYieldMin, 0)} yield`, value: formatRand(deal.priceForTargetYield) },
        ]),
        notice(meets ? 'ok' : 'warn', meets ? `The deal returns more than your target of ${formatPercent(setup.targetReturn, 1)} a year.` : `The deal returns less than your target of ${formatPercent(setup.targetReturn, 1)} a year. Negotiate the price, or look for a higher rent.`),
        deal.firstYearMonthly < 0
          ? notice('warn', `In its first full year the property costs you ${formatRand(-deal.firstYearMonthly)} a month after tax. Most of the return comes from the sale, so you need that money every month until then. Offer at most ${formatRand(deal.maxOfferForCashFlow)} to break even.`)
          : null,
        dataTable(
          'Cash each year',
          [{ label: 'Tax year' }, { label: 'Cash flow', numeric: true }, { label: 'Extra tax', numeric: true }, { label: 'After tax', numeric: true }],
          [
            ['Purchase', formatRand(-deal.cashUpfront), '', formatRand(-deal.cashUpfront)],
            ...deal.years.map((year) => [String(year.year), formatRand(year.cashFlow), formatRand(-year.extraTax), formatRand(year.afterTax)]),
            ['Sale', formatRand(deal.sale.netCash), '', formatRand(deal.sale.netCash)],
          ],
        ),
        statement('Deal summary', [
          money('Cash back over the years, with the sale', deal.totalBack),
          text('Cash back for each rand you put in', `${deal.multiple.toFixed(2)} x`),
          money(`Value today at your ${formatPercent(setup.targetReturn, 1)} target (NPV)`, deal.npv, 'total'),
          money(`The same cash in other investments at ${formatPercent(setup.savingsRate, 1)}`, deal.alternative, 'sub'),
          text('Gross yield', formatPercent(deal.grossYield)),
          text('Rent / instalment (DSCR)', deal.dscr.toFixed(2)),
          money('Capital gains tax on the sale', deal.sale.capitalGainsTax, 'sub'),
        ]),
        notice('info', 'A positive NPV means the deal beats your target return. The rand you get back in later years is worth less, so the return a year (IRR) is the fairest single figure.'),
      ];
    },
  },
  {
    id: 'stress',
    kind: 'plain',
    title: 'What if interest rates rise?',
    intro: 'Every bond moves with the repo rate. Each step re-prices your bonds on their balance and remaining term. The extra interest is deductible, so part of it comes back as tax.',
    inputs: ['stressStepPercent', 'stressSteps', 'repoRate'],
    render: ({ setup, ledger, year }) => {
      const rows = stressTest(setup, year, ledger);
      const worst = rows[rows.length - 1];
      return [
        dataTable(
          'Rate rises',
          [{ label: 'Rise' }, { label: 'Prime', numeric: true }, { label: 'Bonds / month', numeric: true }, { label: 'Cash flow / month', numeric: true }, { label: 'Net effect on salary', numeric: true }, { label: 'Share of take-home pay', numeric: true }],
          rows.map((row) => [row.rise === 0 ? 'Now' : `+${formatPercent(row.rise)}`, formatPercent(row.prime), formatRand(row.instalments), formatRand(row.cashFlow), formatRand(row.netMonthly), formatPercent(Math.max(0, row.shareOfPay), 1)]),
        ),
        worst ? notice(worst.shareOfPay > 25 ? 'bad' : 'info', `At prime ${formatPercent(worst.prime)}, your properties take ${formatRand(Math.max(0, -worst.netMonthly))} a month from your take-home pay. Keep a reserve of a few months of this amount.`) : null,
      ];
    },
  },
  {
    id: 'payoff',
    kind: 'property',
    title: 'Pay off the bond or invest?',
    intro: 'Pay an extra amount into the bond each month, or invest it. On a rental bond the interest is deductible, so the saving on the bond is smaller than the bond rate.',
    prefer: 'owned',
    propertyInputs: [],
    inputs: ['extraMonthlyPayment', 'holdYears', 'savingsRate', 'investTaxFree'],
    render: ({ setup, property, ledger, year }) => {
      const result = payOffOrInvest(setup, property, year, ledger);
      return [
        stats([
          { label: 'Bond rate', value: formatPercent(result.bondRate) },
          { label: 'Bond rate after tax', value: formatPercent(result.afterTaxBondRate) },
          { label: 'Investment return after tax', value: formatPercent(result.investRate) },
          { label: 'Better choice', value: result.better === 'bond' ? 'Pay off the bond' : 'Invest', tone: 'ok' },
        ]),
        statement('Compared', [
          money(`Into the bond for ${result.years} years: bond lower by`, result.bondLower),
          result.freedValue !== 0 ? money('Plus: payments freed once the bond is paid off, invested', result.freedValue) : null,
          money(`Less: tax you lose on the interest saved (${formatPercent(result.marginal, 0)})`, -result.taxLost),
          money('Gain from paying off the bond', result.bondGain, 'total'),
          money(`Invested for ${result.years} years`, result.investValue, 'total'),
          money('Interest saved on the bond', result.interestSaved, 'sub'),
          text('The bond ends earlier by', monthsText(result.monthsSaved), 'sub'),
        ].filter((line) => line !== null)),
        notice('info', 'Money in an access bond stays available to withdraw. Interest on money you withdraw for private use is not deductible. Keep the tax-free savings account within its annual and lifetime limits.'),
      ];
    },
  },
  {
    id: 'refinance',
    kind: 'property',
    title: 'Refinance and release equity',
    intro: 'Raise the bond on a property to fund the deposit on the next one. The bank checks that the rent covers all your bonds.',
    prefer: 'owned',
    propertyInputs: [],
    inputs: ['refinanceYear', 'refinanceLtv', 'refinanceLtvMax', 'valuationFee', 'propertyGrowth', 'targetDscr'],
    render: ({ setup, property, year }) => {
      const result = refinance(setup, property, year + setup.refinanceYear - 1);
      const met = result.dscr >= setup.targetDscr;
      return [
        stats([
          { label: `Value in ${result.year}`, value: formatRand(result.value) },
          { label: 'Bond owed', value: formatRand(result.balance) },
          { label: 'Equity you can release', value: formatRand(result.release), tone: 'ok' },
          { label: 'DSCR after', value: result.dscr.toFixed(2), tone: met ? 'ok' : 'warn' },
        ]),
        statement('Refinance', [
          money('Equity', result.equity),
          money(`New bond at ${formatPercent(setup.refinanceLtv, 0)} of the value`, result.newBond),
          money('Equity you can release', result.release, 'total'),
          money(`At the bank limit of ${formatPercent(setup.refinanceLtvMax, 0)}`, result.releaseMax, 'sub'),
          money('Bank valuation fee', -setup.valuationFee, 'sub'),
          money('Instalment now', result.oldInstalment),
          money('Instalment on the new bond', result.newInstalment, 'total'),
          money('Rent of all your properties / month', result.portfolioRent),
          money('All your bond instalments / month', result.portfolioInstalments),
        ]),
        notice(met ? 'ok' : 'warn', `The rent covers your bonds ${result.dscr.toFixed(2)} times. The bank target is ${setup.targetDscr.toFixed(2)}.`),
        notice('info', 'The interest on the extra bond is deductible only if you use the money to earn income, such as the deposit on another rental.'),
      ];
    },
  },
  {
    id: 'sale',
    kind: 'property',
    title: 'Sell and pay capital gains tax',
    intro: 'What you keep when you sell, after the estate agent, the bond, and capital gains tax at your rates.',
    prefer: 'owned',
    propertyInputs: ['improvementsCost'],
    inputs: ['holdYears', 'propertyGrowth', 'sellingCommissionPercent', 'cgtInclusionRate', 'cgtAnnualExclusion'],
    render: ({ setup, property, ledger, year }) => {
      const result = sale(setup, property, year + setup.holdYears - 1, ledger);
      return [
        stats([
          { label: `Value in ${result.year}`, value: formatRand(result.value) },
          { label: 'Capital gain', value: formatRand(result.gain) },
          { label: 'Capital gains tax', value: formatRand(result.capitalGainsTax), tone: 'warn' },
          { label: 'Cash after the sale', value: formatRand(result.netCash), tone: result.netCash >= 0 ? 'ok' : 'warn' },
        ]),
        statement('Sale', [
          money('Selling price', result.value),
          money(`Less: commission (${formatPercent(setup.sellingCommissionPercent, 1)} + VAT)`, -result.commission),
          money('Proceeds', result.proceeds, 'total'),
          money('Less: base cost (price, duty, transfer fees, improvements)', -result.baseCost),
          money('Capital gain', result.gain, 'total'),
          money('After the annual exclusion', result.afterExclusion),
          money(`Taxable gain (${formatPercent(setup.cgtInclusionRate, 0)} included)`, result.taxableGain),
          money('Capital gains tax at your rates', result.capitalGainsTax, 'total'),
          money('Less: bond still owed', -result.bondBalance),
          money('Cash after the sale and the tax', result.netCash, 'total'),
        ]),
        notice('info', 'Keep the invoices for improvements: they increase the base cost. Selling in a year with a lower income lowers the tax on the gain.'),
      ];
    },
  },
  {
    id: 'affordability',
    kind: 'property',
    title: 'Can I afford this property?',
    intro: 'The instalment limit on your salary, less the bonds you already pay.',
    prefer: 'considering',
    propertyInputs: ['depositPercent', 'primeMargin', 'bondTermMonths'],
    inputs: ['monthlySalary', 'otherMonthlyTaxable', 'maxInstalmentToIncome', 'bankRentCountedPercent'],
    render: ({ setup, property }) => {
      const result = affordability(setup, property);
      const planned = purchase(setup, property).instalment;
      const fits = planned <= result.maxInstalment;
      return [
        stats([
          { label: 'Instalment you can still afford', value: formatRand(result.maxInstalment) },
          { label: 'Largest new bond', value: formatRand(result.maxBond) },
          { label: 'Largest price', value: formatRand(result.maxPrice) },
        ]),
        statement('Affordability', [
          money('Gross monthly income', result.grossMonthly),
          money(`Rent the bank counts (${formatPercent(setup.bankRentCountedPercent, 0)})`, result.rentCounted),
          money(`Bank limit (${formatPercent(setup.maxInstalmentToIncome, 0)})`, result.limit),
          money('Less: the bonds you already pay', -result.existing),
          money('Instalment you can still afford', result.maxInstalment, 'total'),
          money(`Instalment on ${property.name}`, planned, 'sub'),
        ]),
        notice(fits ? 'ok' : 'warn', fits ? `The bond on ${property.name} fits inside the limit.` : `The bond on ${property.name} is above the limit. Expect the bank to ask for a larger deposit, or to count part of your rental income.`),
      ];
    },
  },
];

export function mountDecisions(container: HTMLElement, context: FinanceContext, toolId: string | undefined, propertyId: string | undefined): void {
  mountTools(container, context, DECISIONS, 'decisions', toolId, propertyId);
}
