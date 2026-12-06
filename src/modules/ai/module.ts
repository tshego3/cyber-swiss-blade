import type { ToolModule } from '../../core/types';

export const aiModule: ToolModule = {
  id: 'ai',
  title: 'On-device AI',
  summary: 'Redact personal data, suggest emoji, transcribe speech, find filler words, clean up audio, speak text in a copied voice, and describe photos on this device.',
  icon: 'chip',
  category: 'AI',
  access: 'public',
  collections: [],
  load: () => import('./view'),
};
