import type { ToolModule } from '../../core/types';

export const audioModule: ToolModule = {
  id: 'audio',
  title: 'Audio trimmer',
  summary: 'Cut an audio file between two markers and save it as WAV. WAV files keep their original quality.',
  icon: 'scissors',
  category: 'Media',
  access: 'public',
  collections: [],
  load: () => import('./view'),
};
