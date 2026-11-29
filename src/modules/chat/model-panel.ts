import { el, replaceChildren } from '../../core/dom';
import { formatBytes } from '../../core/format';
import { button, confirmAction, dropZone, errorState, field, loadingState, openFormDialog, segmented, selectControl } from '../../core/ui';
import {
  CHAT_CATALOG,
  DEFAULT_CONTEXT,
  cachedEntries,
  contextSize,
  ggufHeaderProblem,
  isVisionModel,
  modelUrls,
  type CachedEntry,
  type CatalogModel,
} from './catalog';
import { readHeader, type ChatClient, type LoadOutcome } from './engine';
import { huggingFaceSearch } from './hf-search';
import type { CachedModel } from './protocol';
import { REMOTE_PRESETS, endpointProblem } from './remote';
import type { Backend, ChatSettings } from './types';
import { chatErrorMessage, setStatus, statusLine } from './status';

export interface LoadedModel {
  readonly name: string;
  readonly vision: boolean;
}

export interface ModelPanelOptions {
  readonly client: ChatClient;
  readonly canEdit: boolean;
  readonly settings: () => ChatSettings;
  readonly apiKey: () => string;
  readonly saveSettings: (patch: Partial<ChatSettings>) => void;
  readonly saveApiKey: (key: string) => Promise<void>;
  readonly onLoaded: (model: LoadedModel) => void;
  readonly onBusy: (busy: boolean) => void;
}

export interface ModelPanel {
  readonly element: HTMLElement;
}

interface ListState {
  readonly cached: readonly CachedModel[];
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
}

const CUSTOM_PRESET = 'custom';
const BACKENDS = [
  { value: 'local', label: 'This device' },
  { value: 'remote', label: 'Online API' },
] as const satisfies readonly { value: Backend; label: string }[];

function isCached(urls: readonly string[], cached: readonly CachedModel[]): boolean {
  return urls.every((url) => cached.some((entry) => entry.url === url));
}

function deviceMemoryGb(): number | null {
  const value: unknown = Reflect.get(navigator, 'deviceMemory');
  return typeof value === 'number' ? value : null;
}

function confirmDownload(model: CatalogModel): Promise<boolean> {
  const memory = deviceMemoryGb();
  return new Promise((resolve) => {
    openFormDialog({
      title: `Download ${model.name}?`,
      body: [
        el('p', { class: 'dialog-text', text: `This downloads ${formatBytes(model.bytes)} from Hugging Face and keeps it in this browser's storage.` }),
        el('p', { class: 'dialog-text' }, ['Licence: ', el('a', { text: model.licence, attrs: { href: model.licenceUrl, target: '_blank', rel: 'noopener noreferrer' } })]),
        memory !== null && memory < model.minDeviceMemoryGb && el('p', { class: 'dialog-text', text: `This device may not have enough memory. The model works best with ${model.minDeviceMemoryGb} GB or more.` }),
      ],
      submitLabel: 'Download',
      onSubmit: () => true,
      onClose: resolve,
    });
  });
}

function link(text: string, href: string): HTMLAnchorElement {
  return el('a', { text, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } });
}

export function modelPanel(options: ModelPanelOptions): ModelPanel {
  const { client } = options;
  let list: ListState = { cached: [], isLoading: true, errorMessage: null };
  let busy = false;
  let loaded: LoadedModel | null = null;

  const status = statusLine();
  const catalogRegion = el('div', { class: 'stack' });
  const cancel = button({ label: 'Cancel', icon: 'close', variant: 'ghost', onClick: () => client.stop() });
  cancel.hidden = true;
  const current = el('p', { class: 'chat-current' });
  const change = button({ label: 'Change model', icon: 'swap', variant: 'ghost', onClick: () => showPicker(true) });
  const currentRow = el('div', { class: 'chat-head', attrs: { hidden: true } }, [current, change]);
  const picker = el('div', { class: 'stack' }, [
    catalogRegion,
    huggingFaceSearch({ onChoose: (model) => void useCatalogModel(model) }),
    el('h3', { class: 'section-title', text: 'Use a file on this device' }),
    dropZone('Drop a .gguf file or click to browse', 'Loads a model from this device. Nothing is uploaded.', (file) => void useFile(file)),
  ]);
  const local = el('div', { class: 'stack' }, [currentRow, picker, el('div', { class: 'row' }, [cancel]), status]);

  const setBusy = (next: boolean): void => {
    busy = next;
    picker.inert = next;
    change.disabled = next;
    cancel.hidden = !next;
    options.onBusy(next);
  };

  const showPicker = (visible: boolean): void => {
    picker.hidden = !visible;
    currentRow.hidden = visible || loaded === null;
  };

  const modelRow = (name: string, meta: readonly (string | HTMLElement)[], urls: readonly string[], onUse: () => void, onDelete: (() => void) | null): HTMLTableRowElement => {
    const cached = isCached(urls, list.cached);
    return el('tr', {}, [
      el('td', {}, [el('div', { class: 'cell-title', text: name }), el('div', { class: 'cell-meta' }, [...meta])]),
      el('td', { class: 'cell-actions' }, [
        button({ label: cached ? 'Use' : 'Download', icon: cached ? 'play' : 'download', variant: cached ? 'primary' : 'secondary', disabled: !options.canEdit, onClick: onUse }),
        cached && onDelete && button({ label: `Delete ${name}`, icon: 'trash', iconOnly: true, variant: 'ghost', disabled: !options.canEdit, onClick: onDelete }),
      ]),
    ]);
  };

  const table = (rows: readonly HTMLTableRowElement[]): HTMLElement =>
    el('div', { class: 'card table-card' }, [
      el('table', { class: 'data-table' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Model', attrs: { scope: 'col' } }), el('th', { attrs: { scope: 'col' } }, [el('span', { class: 'visually-hidden', text: 'Actions' })])])]),
        el('tbody', {}, rows),
      ]),
    ]);

  const renderCatalog = (): void => {
    if (list.isLoading) return replaceChildren(catalogRegion, [loadingState('Checking downloaded models')]);
    if (list.errorMessage) return replaceChildren(catalogRegion, [errorState(list.errorMessage, () => void refresh())]);
    const catalogRows = CHAT_CATALOG.map((model) => {
      const urls = modelUrls(model);
      const size = isCached(urls, list.cached) ? 'Downloaded' : formatBytes(model.bytes);
      return modelRow(model.name, [`${model.params} · ${model.quant} · ${size}${isVisionModel(model) ? ' · Reads images' : ''} · `, link(model.licence, model.licenceUrl)], urls, () => void useCatalogModel(model), () => void removeModel(model.name, urls, model.bytes));
    });
    const others = cachedEntries(list.cached, CHAT_CATALOG);
    replaceChildren(catalogRegion, [
      el('h3', { class: 'section-title', text: 'Models' }),
      table(catalogRows),
      others.length > 0 && el('h3', { class: 'section-title', text: 'Other downloaded models' }),
      others.length > 0 && table(others.map((entry) => modelRow(entry.name, [`Downloaded · ${formatBytes(entry.bytes)}`], entry.urls, () => void useEntry(entry), () => void removeModel(entry.name, entry.urls, entry.bytes)))),
    ]);
  };

  const setList = (patch: Partial<ListState>): void => {
    list = { ...list, ...patch };
    renderCatalog();
  };

  const refresh = async (): Promise<void> => {
    setList({ isLoading: true, errorMessage: null });
    try {
      setList({ cached: await client.listCached(), isLoading: false });
    } catch (error) {
      setList({ isLoading: false, errorMessage: chatErrorMessage(error) });
    }
  };

  const finish = (outcome: LoadOutcome, name: string): void => {
    if (outcome.kind === 'stopped') return setStatus(status, 'muted', 'Cancelled. An unfinished download starts again from the beginning next time.');
    loaded = { name, vision: outcome.vision };
    current.textContent = `Model: ${name}${outcome.vision ? ' (reads images)' : ''}`;
    setStatus(status, 'muted', '');
    showPicker(false);
    options.onLoaded(loaded);
  };

  const load = async (name: string, task: () => Promise<LoadOutcome>, startLabel: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setStatus(status, 'muted', startLabel);
    try {
      finish(await task(), name);
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const progress = (fallback: number) => (done: number, total: number): void => {
    const size = total || fallback;
    setStatus(status, 'muted', done >= size ? 'Loading the model…' : `Downloading ${formatBytes(done)} of ${formatBytes(size)}`);
  };

  const useCatalogModel = async (model: CatalogModel): Promise<void> => {
    const urls = modelUrls(model);
    const cached = isCached(urls, list.cached);
    if (busy || (!cached && !(await confirmDownload(model)))) return;
    await load(model.name, () => client.loadUrls(urls, contextSize(model.contextLength), progress(model.bytes)), cached ? 'Loading the model…' : 'Starting the download…');
  };

  const useEntry = (entry: CachedEntry): Promise<void> => load(entry.name, () => client.loadUrls(entry.urls, DEFAULT_CONTEXT, progress(entry.bytes)), 'Loading the model…');

  const useFile = async (file: File): Promise<void> => {
    const problem = ggufHeaderProblem(await readHeader(file), file.size);
    if (problem) return setStatus(status, 'error', problem);
    await load(file.name.replace(/\.gguf$/i, ''), () => client.loadFiles([file], DEFAULT_CONTEXT), 'Loading the model…');
  };

  const removeModel = async (name: string, urls: readonly string[], bytes: number): Promise<void> => {
    if (!(await confirmAction(`Delete ${name}?`, `This removes ${formatBytes(bytes)} from this browser. You can download it again later.`, 'Delete'))) return;
    try {
      await client.remove(urls);
      setStatus(status, 'ok', `Deleted ${name}.`);
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
    await refresh();
  };

  const remote = remoteSettings(options);
  const backendSwitch = segmented<Backend>('Where the model runs', BACKENDS, options.settings().backend, (next) => {
    options.saveSettings({ backend: next });
    showBackend(next);
  });
  const showBackend = (backend: Backend): void => {
    local.hidden = backend !== 'local';
    remote.hidden = backend !== 'remote';
  };
  showBackend(options.settings().backend);
  void refresh();

  return {
    element: el('section', { class: 'card stack' }, [el('div', { class: 'chat-head' }, [el('h2', { class: 'section-title', text: 'Model' }), backendSwitch]), local, remote]),
  };
}

function remoteSettings(options: ModelPanelOptions): HTMLElement {
  const initial = options.settings();
  const presetFor = (url: string): string => REMOTE_PRESETS.find((preset) => preset.url === url)?.id ?? CUSTOM_PRESET;
  const presets = selectControl<string>('remote-preset', [...REMOTE_PRESETS.map((preset) => ({ value: preset.id, label: preset.name })), { value: CUSTOM_PRESET, label: 'Other OpenAI-compatible API' }], presetFor(initial.remoteUrl));
  const url = el('input', { class: 'input', attrs: { type: 'url', value: initial.remoteUrl, placeholder: 'https://example.com/v1/chat/completions', 'aria-label': 'Endpoint address', autocomplete: 'off' } });
  const model = el('input', { class: 'input', attrs: { type: 'text', value: initial.remoteModel, placeholder: 'Model name', 'aria-label': 'Model name', autocomplete: 'off' } });
  const key = el('input', { class: 'input', attrs: { type: 'password', value: options.apiKey(), placeholder: 'Only if the API needs one', 'aria-label': 'API key', autocomplete: 'off' } });
  const status = statusLine();

  presets.addEventListener('change', () => {
    const preset = REMOTE_PRESETS.find((entry) => entry.id === presets.value);
    if (!preset) return;
    url.value = preset.url;
    model.value = preset.model;
  });

  const save = async (): Promise<void> => {
    const problem = endpointProblem(url.value);
    if (problem) return setStatus(status, 'error', problem);
    if (!model.value.trim()) return setStatus(status, 'error', 'Enter the model name the API expects.');
    const preset = REMOTE_PRESETS.find((entry) => entry.url === url.value.trim());
    if (preset?.needsKey && !key.value.trim()) return setStatus(status, 'error', `${preset.name} needs an API key.`);
    options.saveSettings({ remoteUrl: url.value.trim(), remoteModel: model.value.trim() });
    try {
      await options.saveApiKey(key.value);
      setStatus(status, 'ok', 'Saved. Messages now go to this API.');
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
  };

  const forget = async (): Promise<void> => {
    key.value = '';
    try {
      await options.saveApiKey('');
      setStatus(status, 'ok', 'The API key is removed from this device.');
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
  };

  return el('div', { class: 'stack', attrs: { hidden: true } }, [
    el('p', { class: 'muted small', text: 'Messages go straight from this browser to the API you choose. They do not pass through this app’s server.' }),
    field('Service', presets),
    el('div', { class: 'grid-2' }, [field('Endpoint address', url, 'An OpenAI-compatible chat completions URL.'), field('Model', model)]),
    field('API key', key, 'Kept on this device only. It never syncs.'),
    el('div', { class: 'row' }, [
      button({ label: 'Save', icon: 'check', variant: 'primary', disabled: !options.canEdit, onClick: () => void save() }),
      button({ label: 'Forget key', icon: 'trash', variant: 'ghost', disabled: !options.canEdit, onClick: () => void forget() }),
    ]),
    status,
  ]);
}
