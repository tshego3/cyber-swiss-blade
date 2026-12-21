import type { ToolModule } from '../../core/types';

export const propertyModule: ToolModule = {
  id: 'property',
  title: 'Property investment',
  summary: 'Plan a South African buy-to-let: bond, cash flow, PAYE, rental tax, savings, refinance, from one setup.',
  icon: 'building',
  category: 'Finance',
  access: 'public',
  collections: [],
  load: () => import('./view'),
};
