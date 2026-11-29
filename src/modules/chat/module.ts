import type { ToolModule } from '../../core/types';
import { CHAT_COLLECTIONS } from './types';

export const chatModule: ToolModule = {
  id: 'chat',
  title: 'Chat',
  summary: 'Chat with a GGUF model that runs in this browser, or with an online API. Chats and prompts sync to your devices.',
  icon: 'message',
  category: 'AI',
  access: 'restricted',
  collections: Object.values(CHAT_COLLECTIONS),
  load: () => import('./view'),
};
