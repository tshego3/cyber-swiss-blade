import type { ToolModule } from '../../core/types';

export const aiModule: ToolModule = {
  id: 'ai',
  title: 'On-device AI',
  summary: 'Chat with a local language model, redact personal data, transcribe speech, and clean up audio on this device.',
  icon: 'chip',
  category: 'AI',
  access: 'public',
  collections: [],
  load: () => import('./view'),
};
