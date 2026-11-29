import type { EmojiSkinTone } from '@desert-ant-labs/emo';
import { el, replaceChildren } from '../../core/dom';
import { copyToClipboard, field, selectControl } from '../../core/ui';
import { formatPercent } from './data';
import { createModelClient } from './engine';
import { errorMessage, modelNote, progressReporter, setStatus, statusLine, type Panel } from './panel';
import type { ResultFor } from './protocol';

type Suggestion = ResultFor<'emo'>['suggestions'][number];

const SUGGESTION_LIMIT = 8;
const DEBOUNCE_MS = 300;
const SKIN_TONES = [
  { value: 'default', label: 'Default' },
  { value: 'light', label: 'Light' },
  { value: 'mediumLight', label: 'Medium light' },
  { value: 'medium', label: 'Medium' },
  { value: 'mediumDark', label: 'Medium dark' },
  { value: 'dark', label: 'Dark' },
] as const satisfies readonly { value: EmojiSkinTone; label: string }[];

function isSkinTone(value: string): value is EmojiSkinTone {
  return SKIN_TONES.some((tone) => tone.value === value);
}

function suggestionButton(suggestion: Suggestion): HTMLButtonElement {
  return el(
    'button',
    {
      class: 'emoji-choice',
      attrs: { type: 'button', 'aria-label': `Copy ${suggestion.emoji}, ${formatPercent(suggestion.confidence)} confidence` },
      on: { click: () => void copyToClipboard(suggestion.emoji) },
    },
    [el('span', { class: 'emoji-glyph', text: suggestion.emoji }), el('span', { class: 'emoji-score mono', text: formatPercent(suggestion.confidence) })],
  );
}

export function emoPanel(): Panel {
  const client = createModelClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request = 0;
  const input = el('input', { class: 'input', attrs: { type: 'text', placeholder: 'Pay my bills', 'aria-label': 'Text', autocomplete: 'off' } });
  const tone = selectControl<EmojiSkinTone>('skin-tone', SKIN_TONES, 'default');
  const choices = el('div', { class: 'emoji-choices', attrs: { 'aria-live': 'polite' } });
  const status = statusLine();

  const suggest = async (): Promise<void> => {
    const text = input.value.trim();
    const current = (request += 1);
    if (!text) return replaceChildren(choices, []);
    try {
      const skinTone = isSkinTone(tone.value) ? tone.value : 'default';
      const { suggestions } = await client.run({ kind: 'emo', text, skinTone, limit: SUGGESTION_LIMIT }, progressReporter(status, 'Thinking'));
      if (current !== request) return;
      replaceChildren(choices, suggestions.map(suggestionButton));
      setStatus(status, 'muted', suggestions.length > 0 ? 'Select an emoji to copy it.' : 'No suggestions for this text.');
    } catch (error) {
      if (current === request) setStatus(status, 'error', errorMessage(error));
    }
  };
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void suggest(), DEBOUNCE_MS);
  };
  input.addEventListener('input', schedule);
  tone.addEventListener('change', schedule);

  const element = el('section', { class: 'card tool-panel stack' }, [
    modelNote({ name: 'Emo', download: '70 MB', url: 'https://desertant.com/models/emo/', note: 'It suggests emoji for short text in 22 languages.' }),
    el('div', { class: 'grid-2' }, [field('Text', input), field('Skin tone', tone)]),
    choices,
    status,
  ]);
  return {
    element,
    dispose: () => {
      clearTimeout(timer);
      client.dispose();
    },
  };
}
