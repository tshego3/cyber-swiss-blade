import type { ToolModule } from '../../core/types';

export const propertyModule: ToolModule = {
  id: 'property',
  title: 'Property investment',
  summary: 'Your rental properties: cash flow, income and expenses, the tax on the rent, growth, and decisions such as buying, refinancing, and selling.',
  icon: 'building',
  category: 'Finance',
  access: 'restricted',
  collections: [],
  load: () => import('./view'),
};
