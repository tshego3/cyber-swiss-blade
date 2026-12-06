import '../tools.css';
import './ai.css';
import type { ModuleContext, Unmount } from '../../core/types';
import { moduleHeader } from '../../core/ui';
import { clearPanel } from './clear-view';
import { emoPanel } from './emo-view';
import type { Panel } from './panel';
import { redactPanel } from './redact-view';
import { uhmPanel } from './uhm-view';
import { visionPanel } from './vision-view';
import { voicePanel } from './voice-view';
import { vozPanel } from './voz-view';

interface Tool {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly create: () => Panel;
}

const TOOLS: readonly [Tool, ...Tool[]] = [
  { id: 'redact', label: 'Redact', subtitle: 'Replace personal data with numbered placeholders, then restore it later.', create: redactPanel },
  { id: 'emo', label: 'Emo', subtitle: 'Get emoji suggestions for short text as you type.', create: emoPanel },
  { id: 'voz', label: 'Voz', subtitle: 'Turn speech into text with a timing for every word.', create: vozPanel },
  { id: 'uhm', label: 'Uhm', subtitle: 'Find filler words in a recording.', create: uhmPanel },
  { id: 'clear', label: 'Clear', subtitle: 'Remove noise and echo from speech and master the loudness.', create: clearPanel },
  { id: 'voice', label: 'Voice', subtitle: 'Speak your text in the voice of a short recording (Kyutai Pocket TTS).', create: voicePanel },
  { id: 'vision', label: 'Vision', subtitle: 'Describe a photo, find and outline objects, and read text (Cactus Mirage).', create: visionPanel },
];

export function mount(root: HTMLElement, context: ModuleContext): Unmount {
  const tool = TOOLS.find((candidate) => candidate.id === context.path[0]) ?? TOOLS[0];
  const panel = tool.create();
  root.append(
    moduleHeader(
      { title: 'On-device AI', subtitle: tool.subtitle },
      'AI tools',
      TOOLS.map((candidate) => ({ label: candidate.label, href: `#/ai/${candidate.id}`, active: candidate === tool })),
    ),
    panel.element,
  );
  return () => {
    panel.dispose();
    root.replaceChildren();
  };
}
