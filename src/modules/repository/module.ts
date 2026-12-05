import type { ToolModule } from '../../core/types';
import { IMPORT_COLLECTION, REPOSITORY_COLLECTIONS } from './types';

export const repositoryModule: ToolModule = {
  id: 'repository',
  title: 'Repository manager',
  summary: 'Keep notes, links, and tracks, and play your tracks from YouTube. Import them one time from a Repository Manager server. They sync to your devices.',
  icon: 'folder',
  category: 'Productivity',
  access: 'restricted',
  collections: [...Object.values(REPOSITORY_COLLECTIONS), IMPORT_COLLECTION],
  load: () => import('./view'),
};
