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
import { RELAY_MODELS_PATH } from '../../../shared/relay';
import { loadApiConfig } from '../../core/api';
import { getJson, isHttpError, postJson } from '../../core/http';
import { getSession } from '../../core/session';
import { REMOTE_PRESETS, endpointProblem, modelsUrl, parseModelList, presetFor, type ModelOption } from './remote';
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
  // Mirrors download and load progress, so the page can show it while the dialog is closed.
  readonly onProgress: (text: string) => void;
}

export interface ModelPanel {
  readonly element: HTMLElement;
  // Call when the panel becomes visible: the online model list loads then, not when Chat opens.
  readonly activate: () => void;
}

interface ListState {
  readonly cached: readonly CachedModel[];
  readonly storageAvailable: boolean;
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
  let list: ListState = { cached: [], storageAvailable: true, isLoading: true, errorMessage: null };
  let busy = false;
  let loaded: LoadedModel | null = null;

  const status = statusLine();
  const report = (tone: 'muted' | 'ok' | 'error', text: string): void => {
    setStatus(status, tone, text);
    options.onProgress(busy && tone === 'muted' ? text : '');
  };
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
      !list.storageAvailable && el('p', { class: 'tool-status', attrs: { 'data-tone': 'error' }, text: 'This browser cannot open its model storage now, so downloaded models do not show and a download may fail. In Safari this happens in Private Browsing or when the disk is almost full. Online APIs still work.' }),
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
      const result = await client.listCached();
      setList({ cached: result.models, storageAvailable: result.available, isLoading: false });
    } catch (error) {
      setList({ isLoading: false, errorMessage: chatErrorMessage(error) });
    }
  };

  const finish = (outcome: LoadOutcome, name: string): void => {
    if (outcome.kind === 'stopped') return report('muted', 'Cancelled. An unfinished download starts again from the beginning next time.');
    loaded = { name, vision: outcome.vision };
    current.textContent = `Model: ${name}${outcome.vision ? ' (reads images)' : ''}`;
    report('muted', '');
    showPicker(false);
    options.onLoaded(loaded);
  };

  const load = async (name: string, task: () => Promise<LoadOutcome>, startLabel: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    report('muted', startLabel);
    try {
      finish(await task(), name);
    } catch (error) {
      report('error', chatErrorMessage(error));
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const progress = (fallback: number) => (done: number, total: number): void => {
    const size = total || fallback;
    report('muted', done >= size ? 'Loading the model…' : `Downloading ${formatBytes(done)} of ${formatBytes(size)}`);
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
    if (problem) return report('error', problem);
    await load(file.name.replace(/\.gguf$/i, ''), () => client.loadFiles([file], DEFAULT_CONTEXT), 'Loading the model…');
  };

  const removeModel = async (name: string, urls: readonly string[], bytes: number): Promise<void> => {
    if (!(await confirmAction(`Delete ${name}?`, `This removes ${formatBytes(bytes)} from this browser. You can download it again later.`, 'Delete'))) return;
    try {
      await client.remove(urls);
      report('ok', `Deleted ${name}.`);
    } catch (error) {
      report('error', chatErrorMessage(error));
    }
    await refresh();
  };

  const remote = remoteSettings(options);
  const backendSwitch = segmented<Backend>('Where the model runs', BACKENDS, options.settings().backend, (next) => {
    options.saveSettings({ backend: next });
    showBackend(next);
    if (next === 'remote') remote.activate();
  });
  const showBackend = (backend: Backend): void => {
    local.hidden = backend !== 'local';
    remote.element.hidden = backend !== 'remote';
  };
  showBackend(options.settings().backend);
  void refresh();

  return {
    element: el('div', { class: 'stack' }, [el('div', { class: 'row' }, [el('span', { class: 'field-label', text: 'Where the model runs' }), backendSwitch]), local, remote.element]),
    activate: () => {
      if (options.settings().backend === 'remote') remote.activate();
    },
  };
}

const OTHER_MODEL = '__other__';

function modelListMessage(error: unknown, relayed: boolean): string {
  if (isHttpError(error) && relayed && error.upstreamStatus === undefined && error.status === 401) return 'Your session with the sync server has ended. Sign in again.';
  if (isHttpError(error) && relayed && error.upstreamStatus === undefined && error.status === 403) return 'You do not have Chat access on the sync server. Ask an administrator.';
  const status = isHttpError(error) ? (error.upstreamStatus ?? error.status) : undefined;
  if (status === 401 || status === 403) return 'The API needs a valid key to list its models. Add the key, then select Load models.';
  if (isHttpError(error) && error.type === 'network') return 'The model list could not be loaded. Check the address, or choose Other and type a model name.';
  return chatErrorMessage(error);
}

// The service's own model list: fixed for some free services, direct when the API answers browser requests,
// and through the sync Worker when it does not. Free models come first.
async function fetchModelOptions(url: string, apiKey: string): Promise<ModelOption[]> {
  const preset = presetFor(url);
  if (preset?.fixedModels) return preset.fixedModels.map((id) => ({ id, free: preset.free }));
  if (preset?.relay) {
    const config = await loadApiConfig();
    const token = getSession()?.token;
    if (!config || !token) throw { type: 'chat', message: 'Sign in to the sync server to load the models of this service.' };
    return parseModelList(await postJson(`${config.baseUrl}/${RELAY_MODELS_PATH}`, { provider: preset.relay, apiKey }, { headers: { Authorization: `Bearer ${token}` } }));
  }
  const listUrl = modelsUrl(url);
  if (!listUrl) throw { type: 'chat', message: 'This address has no model list. Choose Other and type a model name.' };
  return parseModelList(await getJson(listUrl, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {} }), preset?.needsKey === false);
}

interface RemoteSettings {
  readonly element: HTMLElement;
  // Loads the model list the first time the section is shown, so a local-only user sends no requests.
  readonly activate: () => void;
}

function remoteSettings(options: ModelPanelOptions): RemoteSettings {
  const initial = options.settings();
  const presetIdFor = (address: string): string => presetFor(address)?.id ?? CUSTOM_PRESET;
  const presets = selectControl<string>('remote-preset', [...REMOTE_PRESETS.map((preset) => ({ value: preset.id, label: preset.name })), { value: CUSTOM_PRESET, label: 'Other OpenAI-compatible API' }], presetIdFor(initial.remoteUrl));
  const url = el('input', { class: 'input', attrs: { type: 'url', value: initial.remoteUrl, placeholder: 'https://example.com/v1/chat/completions', 'aria-label': 'Endpoint address', autocomplete: 'off' } });
  const key = el('input', { class: 'input', attrs: { type: 'password', value: options.apiKey(), placeholder: 'Only if the API needs one', 'aria-label': 'API key', autocomplete: 'off' } });
  const modelSelect = el('select', { class: 'input', attrs: { name: 'remote-model', 'aria-label': 'Model' } });
  const customModel = el('input', { class: 'input', attrs: { type: 'text', placeholder: 'Type the model name the API expects', 'aria-label': 'Model name', autocomplete: 'off', hidden: true } });
  const modelStatus = statusLine();
  const status = statusLine();
  const keyHelp = el('p', { class: 'field-hint' });
  let request = 0;
  let activated = false;

  const showKeyHelp = (): void => {
    const preset = presetFor(url.value);
    replaceChildren(keyHelp, preset ? [`${preset.keyHint} `, link('Get a key', preset.keyUrl), preset.relay ? ' This service goes through your sync server, because it does not accept browser requests.' : ''] : ['Only if the API needs one.']);
  };

  const chosenModel = (): string => (modelSelect.value === OTHER_MODEL ? customModel.value.trim() : modelSelect.value);

  // Lists the models (free ones first, labelled), keeps the current choice selected, and offers Other for a typed name.
  const fillModels = (models: readonly ModelOption[], current: string): void => {
    const known = current === '' || models.some((option) => option.id === current);
    replaceChildren(modelSelect, [
      el('option', { text: models.length > 0 ? 'Choose a model' : 'Load the models, or choose Other', attrs: { value: '' } }),
      ...models.map((option) => el('option', { text: option.free ? `${option.id} · Free` : option.id, attrs: { value: option.id } })),
      el('option', { text: 'Other (type a name)', attrs: { value: OTHER_MODEL } }),
    ]);
    modelSelect.value = known ? current : OTHER_MODEL;
    customModel.value = known ? '' : current;
    customModel.hidden = modelSelect.value !== OTHER_MODEL;
  };

  // `current` is the model to keep selected: the saved one at first, nothing after a service change.
  const loadModels = async (current = chosenModel()): Promise<void> => {
    if (endpointProblem(url.value)) return setStatus(modelStatus, 'muted', '');
    const id = (request += 1);
    setStatus(modelStatus, 'muted', 'Loading the models…');
    try {
      const models = await fetchModelOptions(url.value, key.value.trim());
      if (id !== request) return;
      fillModels(models, current);
      const free = models.filter((option) => option.free).length;
      const summary = free > 0 && free < models.length ? `${models.length} models, ${free} free (listed first).` : `${models.length} models.`;
      setStatus(modelStatus, 'muted', models.length > 0 ? `${summary} Choose one.` : 'This API listed no models. Choose Other and type a name.');
    } catch (error) {
      if (id === request) setStatus(modelStatus, 'error', modelListMessage(error, presetFor(url.value)?.relay !== undefined));
    }
  };

  presets.addEventListener('change', () => {
    const preset = REMOTE_PRESETS.find((entry) => entry.id === presets.value);
    if (!preset) return;
    url.value = preset.url;
    fillModels([], '');
    showKeyHelp();
    void loadModels('');
  });
  url.addEventListener('input', showKeyHelp);
  url.addEventListener('change', () => {
    fillModels([], '');
    void loadModels('');
  });
  key.addEventListener('change', () => void loadModels());
  modelSelect.addEventListener('change', () => {
    customModel.hidden = modelSelect.value !== OTHER_MODEL;
    if (!customModel.hidden) customModel.focus();
  });

  const save = async (): Promise<void> => {
    const problem = endpointProblem(url.value);
    if (problem) return setStatus(status, 'error', problem);
    if (!chosenModel()) return setStatus(status, 'error', 'Choose a model, or choose Other and type its name.');
    const preset = presetFor(url.value);
    if (preset?.needsKey && !key.value.trim()) return setStatus(status, 'error', `${preset.name} needs an API key.`);
    options.saveSettings({ remoteUrl: url.value.trim(), remoteModel: chosenModel() });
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

  showKeyHelp();
  fillModels(initial.remoteModel ? [{ id: initial.remoteModel, free: false }] : [], initial.remoteModel);

  const element = el('div', { class: 'stack', attrs: { hidden: true } }, [
    el('p', { class: 'muted small', text: 'Messages go from this browser to the API you choose. NVIDIA and Ollama Cloud go through your sync server, which passes them on and stores nothing.' }),
    field('Service', presets),
    field('Endpoint address', url, 'An OpenAI-compatible chat completions URL, or a free address with {prompt} where the message goes.'),
    field('API key', key, 'Kept on this device only. It never syncs.'),
    keyHelp,
    el('div', { class: 'field' }, [
      el('span', { class: 'field-label', text: 'Model' }),
      el('div', { class: 'row chat-model-pick' }, [modelSelect, button({ label: 'Load models', icon: 'refresh', iconOnly: true, variant: 'ghost', onClick: () => void loadModels() })]),
      customModel,
      modelStatus,
    ]),
    el('div', { class: 'row' }, [
      button({ label: 'Save', icon: 'check', variant: 'primary', disabled: !options.canEdit, onClick: () => void save() }),
      button({ label: 'Forget key', icon: 'trash', variant: 'ghost', disabled: !options.canEdit, onClick: () => void forget() }),
    ]),
    status,
  ]);
  return {
    element,
    activate: () => {
      if (activated) return;
      activated = true;
      void loadModels(options.settings().remoteModel);
    },
  };
}
