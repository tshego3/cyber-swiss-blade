import { taxYearDates } from '../../core/finance/calc';
import { formatPercent, formatRand } from '../../core/finance/data';
import { ledger as statement, money, notice, stats } from '../../core/finance/parts';
import { annuitySaving, provisionalPlan } from '../../core/finance/tools';
import type { Tool } from '../../core/finance/tools-view';

export const IRP6_TOOL: Tool =
  {
    id: 'irp6',
    kind: 'plain',
    title: 'Provisional tax (IRP6)',
    intro: 'The two payments for this tax year, and whether your estimate is high enough to avoid the underestimation penalty.',
    inputs: ['irp6EstimatePercent', 'irp6PaidPercent', 'lastAssessedTaxableIncome', 'lastAssessedTaxYear', 'provisionalIncomeLimit', 'irp6PaymentRule'],
    render: ({ setup, ledger, year }) => {
      const plan = provisionalPlan(setup, year, ledger);
      const dates = taxYearDates(setup, year);
      return [
        plan.provisional ? null : notice('ok', 'You are not a provisional taxpayer this year: your rental profit and interest are below the test amount. These figures apply if you register anyway.'),
        setup.lastAssessedTaxableIncome === 0 ? notice('info', 'Enter the taxable income from your last assessment (ITA34) above. Without it, the penalty test uses a basic amount of 0.') : null,
        stats([
          { label: 'Expected taxable income', value: formatRand(plan.expected) },
          { label: 'Your estimate', value: formatRand(plan.estimate) },
          { label: 'Basic amount', value: formatRand(plan.basicAmount) },
          { label: 'Safe minimum estimate', value: formatRand(plan.safeMinimum) },
          { label: 'Penalty risk', value: formatRand(plan.penalty + plan.latePenalty), tone: plan.penalty + plan.latePenalty > 0 ? 'bad' : 'ok' },
        ]),
        statement('IRP6 payments', [
          money('Tax on your estimate (after rebates and credits)', plan.liability),
          money('Less: PAYE for the year', -plan.paye),
          money(`First payment by ${dates.firstIrp6}`, plan.firstPayment, 'total'),
          money(`Second payment by ${dates.secondIrp6}`, plan.secondPayment, 'total'),
          money(`Paid in time (${formatPercent(setup.irp6PaidPercent, 0)})`, plan.paid, 'sub'),
        ]),
        statement('Underestimation penalty test', [
          money('Tax on the safe minimum estimate', plan.taxRequired),
          money(setup.irp6PaymentRule ? 'Tax counted: your estimate, up to PAYE and the IRP6 paid in time' : 'Tax counted: the tax on your estimate', plan.taxCounted),
          money(`Underestimation penalty (${formatPercent(setup.provisionalPenaltyRate, 0)} of the shortfall)`, plan.penaltyBeforeOffset),
          money(`Less: late payment penalty (${formatPercent(setup.latePaymentPenaltyPercent, 0)} of the unpaid IRP6)`, -Math.min(plan.latePenalty, plan.penaltyBeforeOffset)),
          money('Underestimation penalty to expect', plan.penalty, 'total'),
          money('Late payment penalty to expect', plan.latePenalty, 'total'),
        ]),
        notice(
          plan.underEstimated ? 'bad' : 'ok',
          plan.underEstimated
            ? `The tax counted is below the tax on the safe minimum. Raise your estimate${setup.irp6PaymentRule ? ', and pay it in full by one month after the second due date' : ''}, to avoid about ${formatRand(plan.penalty + plan.latePenalty)} in penalties.`
            : 'Your estimate and payments are high enough to avoid the underestimation penalty.',
        ),
        notice('info', `Up to ${formatRand(setup.provisionalIncomeLimit)} of taxable income, the safe minimum is the lower of ${formatPercent(setup.provisionalLowerPercent, 0)} of the actual figure and the basic amount; above it, ${formatPercent(setup.provisionalUpperPercent, 0)}. The basic amount is the taxable income on your latest assessment, without taxable capital gains and retirement lump sums. The Tax Administration Laws Amendment Bill 2026 raises the limit to R1,800,000 and adds the payment test. Change both in Setup when it is law.`),
      ];
    },
  };

export const ANNUITY_TOOL: Tool =
  {
    id: 'annuity',
    kind: 'plain',
    title: 'Retirement annuity tax saving',
    intro: 'The tax that a retirement annuity contribution saves on assessment, within the deduction limit.',
    inputs: ['raMonthlyContribution', 'pensionContribution'],
    render: ({ setup, ledger, year }) => {
      const result = annuitySaving(setup, year, ledger);
      return [
        stats([
          { label: 'Contribution / year', value: formatRand(result.annualContribution) },
          { label: 'Tax saving / year', value: formatRand(result.taxSaving), tone: 'ok' },
          { label: 'Real cost / year', value: formatRand(result.netCost) },
        ]),
        statement('Retirement annuity', [
          money('Retirement deduction now', result.deductionBefore),
          money('Retirement deduction with the annuity', result.deductionAfter),
          money('Tax saving', result.taxSaving, 'total'),
          money('Contribution less the tax saving', result.netCost, 'total'),
        ]),
        notice('info', 'A contribution above the limit carries forward to later years. A rental profit raises your taxable income, so it can raise the limit too.'),
      ];
    },
  };
