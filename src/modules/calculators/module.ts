import type { ToolModule } from '../../core/types';

export const calculatorsModule: ToolModule = {
  id: 'calculators',
  title: 'Finance calculators',
  summary: 'Loan and bond repayments, what a bank can lend you, vehicle finance, and savings growth, using your own figures.',
  icon: 'calculator',
  category: 'Finance',
  access: 'restricted',
  collections: [],
  load: () => import('./view'),
};
