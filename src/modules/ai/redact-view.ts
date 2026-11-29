import { el } from '../../core/dom';
import { button, copyToClipboard, field } from '../../core/ui';
import { formatPercent, labelName, restorePlaceholders, type ToolError } from './data';
import { createModelClient } from './engine';
import { dataTable, modelNote, progressReporter, runTask, setRows, statusLine, type Panel } from './panel';
import type { RedactItem } from './protocol';

const EMPTY_TEXT: ToolError = { type: 'empty-input', message: 'Type or paste some text first.' };

function outputBlock(label: string, output: HTMLTextAreaElement): HTMLElement[] {
  return [
    el('div', { class: 'output-head' }, [
      el('span', { class: 'field-label', text: label }),
      button({ label: `Copy ${label.toLowerCase()}`, icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyToClipboard(output.value) }),
    ]),
    output,
  ];
}

export function redactPanel(): Panel {
  const client = createModelClient();
  let items: readonly RedactItem[] = [];
  const input = el('textarea', { class: 'input', attrs: { rows: 8, placeholder: 'Email Anna Jansen at anna@example.com or call +27 82 555 0100.', 'aria-label': 'Text to redact', spellcheck: 'false' } });
  const includeOrg = el('input', { attrs: { type: 'checkbox' } });
  const output = el('textarea', { class: 'input', attrs: { rows: 6, readonly: true, 'aria-label': 'Redacted text' } });
  const findings = el('tbody');
  const status = statusLine();
  const results = el('div', { class: 'stack', attrs: { hidden: true } }, [...outputBlock('Redacted text', output), dataTable(['Placeholder', 'Type', 'Original', 'Confidence'], findings)]);

  const processed = el('textarea', { class: 'input', attrs: { rows: 5, placeholder: 'Paste text that still contains the placeholders, for example a reply from another tool.', 'aria-label': 'Text with placeholders' } });
  const restored = el('textarea', { class: 'input', attrs: { rows: 5, readonly: true, 'aria-label': 'Restored text' } });
  const restore = el('section', { class: 'card tool-panel stack', attrs: { hidden: true } }, [
    el('h2', { class: 'section-title', text: 'Restore the originals' }),
    field('Text with placeholders', processed),
    el('div', { class: 'row' }, [button({ label: 'Restore', icon: 'refresh', onClick: () => (restored.value = restorePlaceholders(processed.value, items)) })]),
    ...outputBlock('Restored text', restored),
  ]);

  const action = button({
    label: 'Redact text',
    icon: 'shield',
    variant: 'primary',
    onClick: () =>
      void runTask(action, status, async () => {
        if (!input.value.trim()) throw EMPTY_TEXT;
        const result = await client.run({ kind: 'redact', text: input.value, includeCompanies: includeOrg.checked }, progressReporter(status));
        items = result.items;
        output.value = result.redactedText;
        setRows(
          findings,
          result.items.map((item) => [item.placeholder, labelName(item.label), item.original, formatPercent(item.confidence)]),
        );
        results.hidden = false;
        restore.hidden = result.items.length === 0;
        return result.items.length === 0 ? 'No personal data found.' : `Replaced ${result.items.length} ${result.items.length === 1 ? 'item' : 'items'} with placeholders.`;
      }),
  });

  const element = el('div', { class: 'stack-lg' }, [
    el('section', { class: 'card tool-panel stack' }, [
      modelNote({ name: 'Redact', download: '85 MB', url: 'https://desertant.com/models/redact/', note: 'It detects names, addresses, contact details, and IDs in 27 European languages.' }),
      field('Text', input),
      el('div', { class: 'toolbar' }, [el('label', { class: 'check' }, [includeOrg, el('span', { text: 'Also redact company names' })]), action]),
      status,
      results,
    ]),
    restore,
  ]);
  return { element, dispose: client.dispose };
}
