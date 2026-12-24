import { ownedProperties } from './calc';
import type { Ledger, PropertySetup } from './types';

// Personal tax does not need a property: there the property steps only ask you to replace or remove the example one.
export type GuideScope = 'tax' | 'property';

export type GuideStepId = 'pay' | 'payslip' | 'rate' | 'properties' | 'owned' | 'records';

export interface GuideStep {
  readonly id: GuideStepId;
  readonly title: string;
  readonly text: string;
  readonly done: boolean;
  readonly optional: boolean;
  readonly href: string;
  readonly action: string;
}

export interface Guide {
  readonly steps: readonly GuideStep[];
  readonly required: number;
  readonly requiredDone: number;
  readonly ready: boolean;
}

// What still needs your figures. A step counts as done once its figures differ from the example figures.
export function setupGuide(setup: PropertySetup, ledger: Ledger, example: PropertySetup, currentTaxYear: number, scope: GuideScope = 'property'): Guide {
  const taxOnly = scope === 'tax';
  const sample = example.properties[0];
  const changedProperty = setup.properties.some(
    (property) => !sample || property.name !== sample.name || property.sellingPrice !== sample.sellingPrice || property.monthlyRent !== sample.monthlyRent || property.bondStart !== sample.bondStart,
  );
  const payDone = setup.monthlySalary !== example.monthlySalary || setup.pensionContribution !== example.pensionContribution || setup.medicalContribution !== example.medicalContribution;
  const steps: GuideStep[] = [
    {
      id: 'pay',
      title: 'Your pay',
      text: 'Copy your salary, pension, and medical aid from your latest payslip. They set your PAYE and the tax on your rent.',
      done: payDone,
      optional: false,
      href: '#/tax/setup/pay',
      action: 'Enter your pay',
    },
    {
      id: 'properties',
      title: 'Your property',
      text: taxOnly
        ? 'An owned property adds its rent to your tax. Enter your rental property in Property investment, or remove the example property if you have none.'
        : 'Enter the price, the bond rate your bank gave you, the month the bond starts, the rent, the levies, and the rates. Add one for each property.',
      done: taxOnly ? setup.properties.length === 0 || changedProperty : setup.properties.length > 0 && changedProperty,
      optional: false,
      href: '#/property/setup/properties',
      action: 'Enter your property',
    },
    {
      id: 'owned',
      title: 'Mark what you own',
      text: 'Set each property you have bought to "I own it". Only those count in your tax. Leave the others as "I am considering it" for the deal analyser.',
      done: ownedProperties(setup).length > 0,
      optional: taxOnly,
      href: '#/property/setup/properties',
      action: 'Set the status',
    },
    {
      id: 'rate',
      title: 'Check the interest rate',
      text: `The repo rate is ${setup.repoRate}%, so prime is ${setup.repoRate + setup.primeSpread}%. Update it when the Reserve Bank changes it.`,
      done: true,
      optional: true,
      href: '#/property/setup/rate',
      action: 'Check the rate',
    },
    {
      id: 'payslip',
      title: 'Your payslip so far this year',
      text: 'Copy the Year To Date Totals from your payslip, so your PAYE matches it to the cent.',
      done: setup.ytdMonths > 0 && setup.ytdTaxYear === currentTaxYear,
      optional: true,
      href: '#/tax/setup/payslip',
      action: 'Enter the year to date',
    },
    {
      id: 'records',
      title: 'Record what really happened',
      text: 'Each month, enter the rent and costs from your statements in Income & expenses. They replace the estimates in your tax.',
      done: ledger.entries.some((entry) => entry.taxYear === currentTaxYear),
      optional: true,
      href: '#/property/income',
      action: 'Open Income & expenses',
    },
  ];
  const required = steps.filter((step) => !step.optional);
  const requiredDone = required.filter((step) => step.done).length;
  return { steps, required: required.length, requiredDone, ready: requiredDone === required.length };
}
