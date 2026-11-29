import type { ToolModule } from '../../core/types';

export const aiModule: ToolModule = {
  id: 'ai',
  title: 'On-device AI',
  summary: 'Redact personal data, suggest emoji, transcribe speech, find filler words, and clean up audio on this device.',
  icon: 'chip',
  category: 'AI',
  access: 'public',
  collections: [],
  load: () => import('./view'),
};
