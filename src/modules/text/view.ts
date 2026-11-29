import '../tools.css';
import { el } from '../../core/dom';
import type { ModuleContext, Unmount } from '../../core/types';
import { button, copyToClipboard, field, moduleHeader, segmented } from '../../core/ui';
import { countText, joinLines, type Separator, type TextCounts } from './convert';

const SEPARATOR_OPTIONS = [
  { value: 'space', label: 'Space' },
  { value: 'comma', label: 'Comma' },
  { value: 'none', label: 'Nothing' },
] as const satisfies readonly { value: Separator; label: string }[];

const COUNT_LABELS: readonly (readonly [keyof TextCounts, string])[] = [
  ['characters', 'Characters'],
  ['charactersWithoutWhitespace', 'Without whitespace'],
  ['whitespace', 'Whitespace'],
  ['words', 'Words'],
  ['lines', 'Lines'],
  ['utf8Bytes', 'UTF-8 bytes'],
  ['utf16Length', 'JS length'],
];

export function mount(root: HTMLElement, context: ModuleContext): Unmount {
  const mode = context.path[0] === 'count' ? 'count' : 'join';
  root.append(
    moduleHeader({ title: 'Text tools', subtitle: 'Clean up and measure text. Everything stays on this device.' }, 'Text tools', [
      { label: 'Join lines', href: '#/text', active: mode === 'join' },
      { label: 'Count', href: '#/text/count', active: mode === 'count' },
    ]),
    mode === 'count' ? countPanel() : joinLinesPanel(),
  );
  return () => root.replaceChildren();
}

function joinLinesPanel(): HTMLElement {
  let separator: Separator = 'space';
  const input = el('textarea', { class: 'input', attrs: { rows: 10, placeholder: 'Type or paste text with line breaks', 'aria-label': 'Input', spellcheck: 'false' } });
  const output = el('textarea', { class: 'input', attrs: { rows: 6, readonly: true, 'aria-label': 'Output' } });
  const status = el('p', { class: 'tool-status', attrs: { role: 'status' } });

  const convert = (): void => {
    const result = joinLines(input.value, separator);
    output.value = result.text;
    status.textContent = result.lines > 0 ? `Joined ${result.lines} ${result.lines === 1 ? 'line' : 'lines'} into 1.` : '';
  };
  input.addEventListener('input', convert);

  return el('section', { class: 'card tool-panel stack' }, [
    field('Input', input),
    el('div', { class: 'toolbar' }, [
      segmented<Separator>('Separator', SEPARATOR_OPTIONS, separator, (next) => {
        separator = next;
        convert();
      }),
    ]),
    el('div', { class: 'output-head' }, [
      el('span', { class: 'field-label', text: 'Output' }),
      button({ label: 'Copy output', icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyToClipboard(output.value) }),
    ]),
    output,
    status,
  ]);
}

function countPanel(): HTMLElement {
  const input = el('textarea', { class: 'input', attrs: { rows: 12, placeholder: 'Type or paste text to count', 'aria-label': 'Text to count', spellcheck: 'false' } });
  const values = new Map(COUNT_LABELS.map(([key]) => [key, el('dd', { class: 'mono', text: '0' })]));
  const update = (): void => {
    const counts = countText(input.value);
    values.forEach((value, key) => (value.textContent = counts[key].toLocaleString()));
  };
  input.addEventListener('input', update);

  return el('section', { class: 'card tool-panel stack' }, [
    field('Text', input),
    el(
      'dl',
      { class: 'stats', attrs: { 'aria-live': 'polite' } },
      COUNT_LABELS.map(([key, label]) => el('div', { class: 'stat' }, [el('dt', { text: label }), values.get(key)])),
    ),
    el('p', { class: 'field-hint', text: 'Characters include spaces, tabs, and line breaks. An emoji or a Windows line break counts as 1. JS length counts UTF-16 code units, like String.length.' }),
  ]);
}
