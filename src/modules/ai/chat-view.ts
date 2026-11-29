import { el, replaceChildren } from '../../core/dom';
import { formatBytes } from '../../core/format';
import { button, confirmAction, copyToClipboard, downloadBlob, dropZone, errorState, field, loadingState, openFormDialog } from '../../core/ui';
import {
  CHAT_CATALOG,
  DEFAULT_CONTEXT,
  DEFAULT_SETTINGS,
  contextSize,
  fileSlug,
  ggufHeaderProblem,
  modelUrls,
  normaliseSettings,
  parseThinking,
  promptTurns,
  transcriptMarkdown,
  type CatalogModel,
  type ChatTurn,
  type GenerationSettings,
} from './chat-data';
import { createChatClient, readHeader, type ChatOutcome } from './chat-engine';
import type { CachedModel } from './chat-protocol';
import { baseName } from './data';
import { errorMessage, setStatus, statusLine, type Panel } from './panel';

type Busy = 'load' | 'generate' | null;

interface ListState {
  readonly cached: readonly CachedModel[];
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
}

const NEAR_BOTTOM_PX = 48;

function isCached(model: CatalogModel, cached: readonly CachedModel[]): boolean {
  return modelUrls(model).every((url) => cached.some((entry) => entry.url === url));
}

function deviceMemoryGb(): number | null {
  const value: unknown = Reflect.get(navigator, 'deviceMemory');
  return typeof value === 'number' ? value : null;
}

function confirmDownload(model: CatalogModel): Promise<boolean> {
  const memory = deviceMemoryGb();
  const lowMemory = memory !== null && memory < model.minDeviceMemoryGb;
  return new Promise((resolve) => {
    openFormDialog({
      title: `Download ${model.name}?`,
      body: [
        el('p', { class: 'dialog-text', text: `This downloads ${formatBytes(model.bytes)} from Hugging Face and keeps it in this browser's storage.` }),
        el('p', { class: 'dialog-text' }, ['Licence: ', el('a', { text: model.licence, attrs: { href: model.licenceUrl, target: '_blank', rel: 'noopener noreferrer' } })]),
        lowMemory && el('p', { class: 'dialog-text', text: `This device may not have enough memory. The model works best with ${model.minDeviceMemoryGb} GB or more.` }),
      ],
      submitLabel: 'Download',
      onSubmit: () => true,
      onClose: resolve,
    });
  });
}

function textBlock(text: string): HTMLParagraphElement {
  return el('p', { class: 'chat-text', text });
}

function messageElement(turn: ChatTurn, streaming: boolean, thinkingOpen: boolean): HTMLElement {
  if (turn.role === 'user') return el('div', { class: 'chat-message chat-user' }, [textBlock(turn.content)]);
  const parsed = parseThinking(turn.content);
  const thinking =
    parsed.thinking !== null &&
    el('details', { class: 'chat-thinking', attrs: { open: thinkingOpen } }, [el('summary', { text: parsed.isThinking && streaming ? 'Thinking…' : 'Thinking' }), textBlock(parsed.thinking)]);
  return el('div', { class: 'chat-message chat-assistant' }, [
    thinking,
    (parsed.answer || streaming) && textBlock(parsed.answer || '…'),
    !streaming && parsed.answer && el('div', { class: 'chat-actions' }, [button({ label: 'Copy reply', icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyToClipboard(parsed.answer) })]),
  ]);
}

export function chatPanel(): Panel {
  const client = createChatClient();
  let list: ListState = { cached: [], isLoading: true, errorMessage: null };
  let busy: Busy = null;
  let modelName = '';
  let turns: readonly ChatTurn[] = [];

  const pickerStatus = statusLine();
  const chatStatus = statusLine();
  const catalogRegion = el('div');
  const cancel = button({ label: 'Cancel download', icon: 'close', variant: 'ghost', onClick: () => client.stop() });
  cancel.hidden = true;
  const pickerBody = el('div', { class: 'stack' }, [
    catalogRegion,
    dropZone('Drop a .gguf file or click to browse', 'Loads a model from this device. Nothing is uploaded.', (file) => void useFile(file)),
  ]);
  const picker = el('section', { class: 'card tool-panel stack' }, [
    el('h2', { class: 'section-title', text: 'Choose a model' }),
    el('p', { class: 'muted small', text: 'Models run in this browser. A downloaded model stays in browser storage, so it also works offline.' }),
    pickerBody,
    el('div', { class: 'row' }, [cancel]),
    pickerStatus,
  ]);

  const log = el('div', { class: 'chat-log', attrs: { 'aria-live': 'polite', 'aria-label': 'Conversation' } });
  const composer = el('textarea', { class: 'input chat-composer', attrs: { rows: 3, placeholder: 'Send a message. Press Enter to send and Shift+Enter for a new line.', 'aria-label': 'Message' } });
  const systemPrompt = el('textarea', { class: 'input', attrs: { rows: 3, 'aria-label': 'System prompt' } });
  systemPrompt.value = DEFAULT_SETTINGS.systemPrompt;
  const temperature = el('input', { class: 'input', attrs: { type: 'number', min: 0, max: 2, step: 0.1, value: DEFAULT_SETTINGS.temperature, 'aria-label': 'Temperature' } });
  const maxTokens = el('input', { class: 'input', attrs: { type: 'number', min: 16, max: 4096, step: 16, value: DEFAULT_SETTINGS.maxTokens, 'aria-label': 'Maximum reply length in tokens' } });
  const title = el('h2', { class: 'section-title' });
  const sendButton = button({ label: 'Send', icon: 'play', variant: 'primary', onClick: () => void send() });
  const stopButton = button({ label: 'Stop', icon: 'stop', onClick: () => client.stop() });
  stopButton.hidden = true;
  const headerActions = [
    button({ label: 'New chat', icon: 'plus', variant: 'ghost', onClick: () => resetChat() }),
    button({ label: 'Download transcript', icon: 'download', variant: 'ghost', onClick: () => downloadTranscript() }),
    button({ label: 'Change model', icon: 'swap', variant: 'ghost', onClick: () => showPicker(true) }),
  ];
  const chat = el('section', { class: 'card tool-panel stack', attrs: { hidden: true } }, [
    el('div', { class: 'chat-head' }, [title, el('div', { class: 'row' }, headerActions)]),
    log,
    composer,
    el('div', { class: 'row' }, [sendButton, stopButton]),
    chatStatus,
    el('details', { class: 'chat-settings' }, [
      el('summary', { text: 'Settings' }),
      el('div', { class: 'stack' }, [field('System prompt', systemPrompt), el('div', { class: 'grid-2' }, [field('Temperature', temperature, '0 to 2. Lower is more focused.'), field('Maximum reply length', maxTokens, 'In tokens, 16 to 4096.')])]),
    ]),
  ]);

  const setBusy = (next: Busy): void => {
    busy = next;
    pickerBody.inert = next !== null;
    cancel.hidden = next !== 'load';
    sendButton.hidden = next === 'generate';
    stopButton.hidden = next !== 'generate';
    headerActions.forEach((action) => (action.disabled = next !== null));
  };

  const showPicker = (visible: boolean): void => {
    picker.hidden = !visible;
    chat.hidden = visible || modelName === '';
    if (!visible) composer.focus();
  };

  const settings = (): GenerationSettings =>
    normaliseSettings({ systemPrompt: systemPrompt.value, temperature: temperature.valueAsNumber, maxTokens: maxTokens.valueAsNumber });

  const renderCatalog = (): void => {
    if (list.isLoading) return replaceChildren(catalogRegion, [loadingState('Checking downloaded models')]);
    if (list.errorMessage) return replaceChildren(catalogRegion, [errorState(list.errorMessage, () => void refreshList())]);
    const rows = CHAT_CATALOG.map((model) => {
      const cached = isCached(model, list.cached);
      return el('tr', {}, [
        el('td', {}, [
          el('div', { class: 'cell-title', text: model.name }),
          el('div', { class: 'cell-meta' }, [`${model.params} · ${model.quant} · ${cached ? 'Downloaded' : formatBytes(model.bytes)} · `, el('a', { text: model.licence, attrs: { href: model.licenceUrl, target: '_blank', rel: 'noopener noreferrer' } })]),
        ]),
        el('td', { class: 'cell-actions' }, [
          button({ label: cached ? 'Use' : 'Download', icon: cached ? 'play' : 'download', variant: cached ? 'primary' : 'secondary', onClick: () => void useCatalogModel(model) }),
          cached && button({ label: `Delete ${model.name}`, icon: 'trash', iconOnly: true, variant: 'ghost', onClick: () => void removeModel(model) }),
        ]),
      ]);
    });
    replaceChildren(catalogRegion, [
      el('div', { class: 'card table-card' }, [
        el('table', { class: 'data-table' }, [
          el('thead', {}, [el('tr', {}, [el('th', { text: 'Model', attrs: { scope: 'col' } }), el('th', { attrs: { scope: 'col' } }, [el('span', { class: 'visually-hidden', text: 'Actions' })])])]),
          el('tbody', {}, rows),
        ]),
      ]),
    ]);
  };

  const setList = (patch: Partial<ListState>): void => {
    list = { ...list, ...patch };
    renderCatalog();
  };

  const refreshList = async (): Promise<void> => {
    setList({ isLoading: true, errorMessage: null });
    try {
      setList({ cached: await client.listCached(), isLoading: false });
    } catch (error) {
      setList({ isLoading: false, errorMessage: errorMessage(error) });
    }
  };

  const resetChat = (): void => {
    turns = [];
    replaceChildren(log, [el('p', { class: 'muted chat-empty', text: 'Send a message to start.' })]);
    setStatus(chatStatus, 'muted', '');
  };

  const activate = (name: string): void => {
    modelName = name;
    title.textContent = `Chatting with ${name}`;
    resetChat();
    setStatus(pickerStatus, 'muted', '');
    showPicker(false);
  };

  const finishLoad = (outcome: ChatOutcome, name: string): void => {
    if (outcome === 'stopped') return setStatus(pickerStatus, 'muted', 'Cancelled. An unfinished download starts again from the beginning next time.');
    activate(name);
  };

  const useCatalogModel = async (model: CatalogModel): Promise<void> => {
    const cached = isCached(model, list.cached);
    if (busy || (!cached && !(await confirmDownload(model)))) return;
    setBusy('load');
    setStatus(pickerStatus, 'muted', cached ? 'Loading the model…' : 'Starting the download…');
    try {
      const outcome = await client.loadUrls(modelUrls(model), contextSize(model.contextLength), model.bytes, (loaded, total) => {
        const size = total || model.bytes;
        setStatus(pickerStatus, 'muted', loaded >= size ? 'Loading the model…' : `Downloading ${formatBytes(loaded)} of ${formatBytes(size)}`);
      });
      finishLoad(outcome, model.name);
    } catch (error) {
      setStatus(pickerStatus, 'error', errorMessage(error));
    } finally {
      setBusy(null);
      void refreshList();
    }
  };

  const useFile = async (file: File): Promise<void> => {
    if (busy) return;
    const problem = ggufHeaderProblem(await readHeader(file), file.size);
    if (problem) return setStatus(pickerStatus, 'error', problem);
    setBusy('load');
    setStatus(pickerStatus, 'muted', 'Loading the model…');
    try {
      finishLoad(await client.loadFiles([file], DEFAULT_CONTEXT), baseName(file.name));
    } catch (error) {
      setStatus(pickerStatus, 'error', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const removeModel = async (model: CatalogModel): Promise<void> => {
    if (!(await confirmAction(`Delete ${model.name}?`, `This removes ${formatBytes(model.bytes)} from this browser. You can download it again later.`, 'Delete'))) return;
    try {
      await client.remove(modelUrls(model));
      setStatus(pickerStatus, 'ok', `Deleted ${model.name}.`);
    } catch (error) {
      setStatus(pickerStatus, 'error', errorMessage(error));
    }
    await refreshList();
  };

  const showReply = (content: string, streaming: boolean): void => {
    const last = log.lastElementChild;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;
    const open = last?.querySelector('details')?.open ?? false;
    const next = messageElement({ role: 'assistant', content }, streaming, open);
    if (last?.classList.contains('chat-assistant')) last.replaceWith(next);
    else log.append(next);
    if (nearBottom) log.scrollTop = log.scrollHeight;
  };

  const send = async (): Promise<void> => {
    const text = composer.value.trim();
    if (!text || busy) return;
    const current = settings();
    composer.value = '';
    log.querySelector('.chat-empty')?.remove();
    turns = [...turns, { role: 'user', content: text }];
    log.append(messageElement({ role: 'user', content: text }, false, false));
    showReply('', true);
    setBusy('generate');
    setStatus(chatStatus, 'muted', 'Generating…');
    let reply = '';
    try {
      const outcome = await client.chat(promptTurns(current, turns), current.temperature, current.maxTokens, (token) => {
        reply += token;
        showReply(reply, true);
      });
      setStatus(chatStatus, 'muted', outcome === 'stopped' ? 'Stopped.' : '');
    } catch (error) {
      setStatus(chatStatus, 'error', errorMessage(error));
    } finally {
      setBusy(null);
    }
    if (reply) turns = [...turns, { role: 'assistant', content: reply }];
    if (reply) showReply(reply, false);
    else log.lastElementChild?.remove();
  };

  const downloadTranscript = (): void => {
    if (turns.length === 0) return setStatus(chatStatus, 'muted', 'There is nothing to download yet.');
    downloadBlob(new Blob([transcriptMarkdown(modelName, turns)], { type: 'text/markdown' }), `chat-${fileSlug(modelName)}.md`);
  };

  composer.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
  });

  void refreshList();
  return { element: el('div', { class: 'stack-lg' }, [picker, chat]), dispose: client.dispose };
}
