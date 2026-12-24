import type { ToolModule } from '../../core/types';

export const taxModule: ToolModule = {
  id: 'tax',
  title: 'Personal tax',
  summary: 'Your PAYE, take-home pay, and tax for the year, checked against your payslip, with provisional tax and retirement annuities.',
  icon: 'receipt',
  category: 'Finance',
  access: 'restricted',
  collections: [],
  load: () => import('./view'),
};
