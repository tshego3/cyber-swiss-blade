import { el, replaceChildren } from '../../core/dom';
import { icon } from '../../core/icons';
import { button, copyToClipboard, downloadBlob, dropZone, field, segmented, selectControl } from '../../core/ui';
import { baseName, progressLabel } from './data';
import { errorMessage, setStatus, statusLine, type Panel } from './panel';
import { createVisionClient } from './vision-client';
import { formatScore, parseVisionResult, toPixels, type Box, type VisionObject, type VisionResult } from './vision-data';

type Focus = 'all' | 'objects' | 'text';

const FOCUS_OPTIONS = [
  { value: 'all', label: 'Everything' },
  { value: 'objects', label: 'Objects' },
  { value: 'text', label: 'Text' },
] as const satisfies readonly { value: Focus; label: string }[];

// The languages that Mirage describes in. Read text (OCR) is Latin script in any language.
const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'de', label: 'German' },
  { value: 'fr', label: 'French' },
  { value: 'es', label: 'Spanish' },
  { value: 'it', label: 'Italian' },
  { value: 'nl', label: 'Dutch' },
  { value: 'pl', label: 'Polish' },
] as const;

type Language = (typeof LANGUAGES)[number]['value'];

const OPTIONS: Readonly<Record<Focus, string>> = {
  all: '{}',
  objects: JSON.stringify({ sections: ['objects'] }),
  text: JSON.stringify({ sections: ['text'] }),
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const MODEL_URL = 'https://huggingface.co/Cactus-Compute/mirage';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Readonly<Record<string, string | number>>, children: readonly SVGElement[] = []): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
}

function note(): HTMLElement {
  return el('p', { class: 'ai-note' }, [
    icon('info', 16),
    el('span', {}, [
      'Vision runs Mirage by Cactus on this device: it describes a photo, finds and outlines objects, and reads text. The first run downloads about 23 MB from Hugging Face, then uses the cached copy. The model and its engine are licensed Apache-2.0. Each download is checked against a fixed SHA-256 before it runs. ',
      el('a', { text: 'Model details', attrs: { href: MODEL_URL, target: '_blank', rel: 'noopener noreferrer' } }),
    ]),
  ]);
}

// The boxes and outlines over the image, in the pixels of the image that the model read.
function overlay(result: VisionResult, width: number, height: number): SVGSVGElement {
  const rect = (box: Box, className: string): SVGRectElement => {
    const x = toPixels(box[0], width);
    const y = toPixels(box[1], height);
    return svg('rect', { class: className, x, y, width: Math.max(1, toPixels(box[2], width) - x), height: Math.max(1, toPixels(box[3], height) - y), 'vector-effect': 'non-scaling-stroke' });
  };
  const outline = (item: VisionObject): SVGPolygonElement | null => {
    if (item.outline.length === 0) return null;
    const points: string[] = [];
    for (let index = 0; index + 1 < item.outline.length; index += 2) points.push(`${toPixels(item.outline[index] ?? 0, width)},${toPixels(item.outline[index + 1] ?? 0, height)}`);
    return svg('polygon', { class: 'vision-outline', points: points.join(' '), 'vector-effect': 'non-scaling-stroke' });
  };
  // The labels scale with the image, so they keep a readable size when a large photo is shown smaller.
  const fontSize = Math.max(12, Math.round(Math.max(width, height) / 40));
  const label = (box: Box, text: string): SVGTextElement => {
    const node = svg('text', { class: 'vision-label', 'font-size': fontSize, x: toPixels(box[0], width) + 4, y: Math.max(fontSize, toPixels(box[1], height) - 4) });
    node.textContent = text;
    return node;
  };
  const shapes: SVGElement[] = [];
  for (const item of result.objects) {
    const shape = outline(item);
    if (shape) shapes.push(shape);
    if (item.box) shapes.push(rect(item.box, 'vision-box'), label(item.box, `${item.id}. ${item.name}`));
  }
  for (const item of result.text) if (item.box) shapes.push(rect(item.box, 'vision-box vision-text-box'));
  return svg('svg', { class: 'vision-overlay', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Found objects and text' }, shapes);
}

function objectRow(item: VisionObject): HTMLTableRowElement {
  const details = [item.position && `position: ${item.position}`, ...item.details.map(([key, value]) => `${key}: ${value}`)].filter(Boolean).join(' · ');
  return el('tr', {}, [el('td', { class: 'mono', text: String(item.id) }), el('td', { text: item.name }), el('td', { class: 'muted', text: details }), el('td', { class: 'mono', text: formatScore(item.score) })]);
}

function table(headings: readonly string[], rows: readonly HTMLTableRowElement[]): HTMLElement {
  return el('div', { class: 'card table-card' }, [
    el('table', { class: 'data-table' }, [el('thead', {}, [el('tr', {}, headings.map((heading) => el('th', { text: heading, attrs: { scope: 'col' } })))]), el('tbody', {}, rows)]),
  ]);
}

export function visionPanel(): Panel {
  const client = createVisionClient();
  let selected: File | null = null;
  let previewUrl = '';
  let focus: Focus = 'all';
  let busy = false;
  const status = statusLine();
  const preview = el('div', { class: 'vision-preview', attrs: { hidden: true } });
  const results = el('div', { class: 'stack', attrs: { hidden: true } });
  const language = selectControl<Language>('language', LANGUAGES, 'en');

  const showImage = (file: File): HTMLImageElement => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    return el('img', { class: 'vision-image', attrs: { src: previewUrl, alt: file.name } });
  };

  const render = (file: File, result: VisionResult, json: string, width: number, height: number): void => {
    replaceChildren(preview, [el('div', { class: 'vision-frame' }, [showImage(file), overlay(result, width, height)])]);
    const textLines = result.text.map((item) => item.text);
    replaceChildren(results, [
      result.scene.length > 0 && el('div', { class: 'vision-tags', attrs: { 'aria-label': 'Scene' } }, result.scene.map(([key, value]) => el('span', { class: 'tag', text: `${key}: ${value}` }))),
      result.objects.length > 0 && el('h3', { class: 'section-title', text: `Objects (${result.objects.length})` }),
      result.objects.length > 0 && table(['#', 'Object', 'Details', 'Confidence'], result.objects.map(objectRow)),
      result.relations.length > 0 && el('ul', { class: 'vision-relations' }, result.relations.map((relation) => el('li', { text: relation }))),
      result.text.length > 0 && el('h3', { class: 'section-title', text: `Text (${result.text.length})` }),
      result.text.length > 0 && table(['Text', 'Confidence'], result.text.map((item) => el('tr', {}, [el('td', { text: item.text }), el('td', { class: 'mono', text: formatScore(item.score) })]))),
      result.objects.length === 0 && result.text.length === 0 && el('p', { class: 'muted', text: 'Mirage found no objects or text in this image.' }),
      result.reasoning && el('p', { class: 'muted small', text: `Model notes (the model's own guesses, check them): ${result.reasoning}` }),
      el('div', { class: 'row' }, [
        textLines.length > 0 && button({ label: 'Copy text', icon: 'copy', onClick: () => void copyToClipboard(textLines.join('\n')) }),
        button({ label: 'Download JSON', icon: 'download', variant: 'ghost', onClick: () => downloadBlob(new Blob([json], { type: 'application/json' }), `${baseName(file.name)}-vision.json`) }),
      ]),
    ]);
    preview.hidden = false;
    results.hidden = false;
  };

  const action = button({
    label: 'Analyse image',
    icon: 'play',
    variant: 'primary',
    disabled: true,
    onClick: () => void analyse(),
  });

  const analyse = async (): Promise<void> => {
    const file = selected;
    if (!file) return;
    busy = true;
    action.disabled = true;
    // A photo selected during the run replaces this one: its result and status are not shown.
    const current = (): boolean => selected === file;
    try {
      const reply = await client.describe(file, OPTIONS[focus], language.value, (stage, fraction) => {
        if (current()) setStatus(status, 'muted', stage === 'download' ? progressLabel('download', fraction) : 'Looking at the image…');
      });
      const result = parseVisionResult(reply.json);
      if (!result) throw { type: 'model-run', message: 'The vision model sent an unexpected result.' };
      if (!current()) return;
      render(file, result, reply.json, reply.width, reply.height);
      setStatus(status, 'ok', `Found ${result.objects.length} object${result.objects.length === 1 ? '' : 's'} and ${result.text.length} line${result.text.length === 1 ? '' : 's'} of text.`);
    } catch (error) {
      if (current()) setStatus(status, 'error', errorMessage(error));
    } finally {
      busy = false;
      action.disabled = selected === null;
    }
  };

  const select = (file: File): void => {
    if (file.type && !file.type.startsWith('image/')) {
      setStatus(status, 'error', 'This file is not an image. Use a JPEG, PNG, or WebP file.');
      return;
    }
    selected = file;
    replaceChildren(preview, [el('div', { class: 'vision-frame' }, [showImage(file)])]);
    preview.hidden = false;
    results.hidden = true;
    action.disabled = busy;
    setStatus(status, 'muted', busy ? 'The current image is still being read. Analyse this one when it finishes.' : '');
  };

  const element = el('section', { class: 'card tool-panel stack' }, [
    note(),
    dropZone('Drop a photo or click to browse', 'JPEG, PNG, WebP, or any image this browser can show', select),
    preview,
    segmented('Find', FOCUS_OPTIONS, focus, (value) => (focus = value)),
    field('Language of the description', language),
    el('div', { class: 'row' }, [action]),
    status,
    results,
  ]);
  return {
    element,
    dispose: () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      client.dispose();
    },
  };
}
