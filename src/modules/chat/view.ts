import '../tools.css';
import './chat.css';
import { RELAY_PATH } from '../../../shared/relay';
import { loadApiConfig } from '../../core/api';
import { onDataChange } from '../../core/db';
import { el, replaceChildren } from '../../core/dom';
import { formatBytes, relativeTime } from '../../core/format';
import { icon } from '../../core/icons';
import type { Entity } from '../../core/repository';
import { getSession } from '../../core/session';
import type { ModuleContext, Unmount } from '../../core/types';
import { button, confirmAction, downloadBlob, emptyState, errorState, field, loadingState, openDialog, openFormDialog, pageHeader } from '../../core/ui';
import { DOCUMENT_ACCEPT, VISION_ACCEPT, createAttachment, type Attachment } from './attachments';
import { appendUserTurn, conversationTitle, fileSlug, historyTurns, normaliseSettings, promptTurns, storedText, transcriptMarkdown, withDocuments, type DocumentText, type GenerationSettings } from './conversation';
import { DEFAULT_SETTINGS, conversations, deleteConversation, loadApiKey, loadSettings, messages, messagesOf, newestFirst, nextSeq, ownedBy, saveApiKey, saveSettings } from './data';
import { createChatClient } from './engine';
import { messageElement, type MessageView } from './messages';
import { modelPanel, type LoadedModel, type ModelPanel } from './model-panel';
import { openPromptLibrary } from './prompts';
import type { ChatBackend } from './protocol';
import { endpointProblem, presetFor, type RemoteTurn } from './remote';
import { chatErrorMessage, setStatus, statusLine } from './status';
import { CHAT_COLLECTIONS, type ChatSettings, type Conversation, type StoredMessage } from './types';

interface ListState {
  readonly items: readonly Entity<Conversation>[];
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
}

const NEAR_BOTTOM_PX = 48;
const COLLECTIONS: readonly string[] = Object.values(CHAT_COLLECTIONS);

function iconButton(label: string, name: Parameters<typeof icon>[0], onClick: () => void): HTMLButtonElement {
  return button({ label, icon: name, iconOnly: true, variant: 'ghost', onClick });
}

export function mount(root: HTMLElement, context: ModuleContext): Unmount {
  const userId = context.user?.id ?? 'local';
  const { canEdit } = context;
  const client = createChatClient();
  let settings: ChatSettings = DEFAULT_SETTINGS;
  let apiKey = '';
  let model: LoadedModel | null = null;
  let list: ListState = { items: [], isLoading: true, errorMessage: null };
  let activeId: string | null = null;
  let history: readonly Entity<StoredMessage>[] = [];
  let attachments: readonly Attachment[] = [];
  let generating = false;
  let loadingModel = false;
  let progress = '';
  let frame = 0;
  let disposed = false;
  let engine: ModelPanel | null = null;
  // Set when Stop is pressed while the backend is still being looked up, before the request starts.
  let cancelRequested = false;
  let modelDialog: HTMLDialogElement | null = null;
  // Document text stays in memory for this visit, by message ID, so follow-up questions can use it. It never syncs.
  const sessionDocuments = new Map<string, readonly DocumentText[]>();

  // Conversations
  const listRegion = el('div', { class: 'chat-list', attrs: { id: 'chat-list' } });
  // On narrow screens the list folds away so the chat comes first.
  const listToggle = el('button', { class: 'button button-ghost chat-list-toggle', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'chat-list' } }, ['Chats']);
  const sidebar = el('aside', { class: 'card chat-sidebar', attrs: { 'aria-label': 'Conversations' } }, [
    el('div', { class: 'row' }, [button({ label: 'New chat', icon: 'plus', variant: 'primary', onClick: () => openConversation(null) }), listToggle]),
    listRegion,
  ]);
  listToggle.addEventListener('click', () => {
    const open = sidebar.classList.toggle('is-open');
    listToggle.setAttribute('aria-expanded', String(open));
  });

  // Chat card: a top bar, the messages, and one composer box.
  const title = el('h2', { class: 'chat-title', text: 'New chat' });
  const modelLabel = el('span', { class: 'chat-model-label' });
  const modelButton = el('button', { class: 'button button-secondary chat-model-button', attrs: { type: 'button' }, on: { click: () => openModelDialog() } }, [icon('chip'), modelLabel, icon('chevron-down')]);
  const deleteButton = iconButton('Delete chat', 'trash', () => void removeConversation());
  const barActions = [iconButton('Prompts', 'list', () => showPrompts()), iconButton('Chat settings', 'settings', () => showSettings()), iconButton('Download transcript', 'download', () => downloadTranscript()), deleteButton];
  const log = el('div', { class: 'chat-log', attrs: { 'aria-live': 'polite', 'aria-label': 'Messages' } });
  const files = el('ul', { class: 'chat-files', attrs: { 'aria-label': 'Files to send' } });
  const composer = el('textarea', { class: 'chat-composer', attrs: { rows: 2, placeholder: 'Message. Enter sends, Shift+Enter adds a line.', 'aria-label': 'Message' } });
  const picker = el('input', { class: 'visually-hidden', attrs: { type: 'file', multiple: true, 'aria-label': 'Attach files' } });
  const status = statusLine();
  const sendButton = button({ label: 'Send', icon: 'play', variant: 'primary', onClick: () => void send() });
  const stopButton = button({
    label: 'Stop',
    icon: 'stop',
    onClick: () => {
      cancelRequested = true;
      client.stop();
    },
  });
  const attachButton = iconButton('Attach files', 'paperclip', () => picker.click());
  stopButton.hidden = true;
  const composerBox = el('div', { class: 'chat-composer-box' }, [files, composer, el('div', { class: 'chat-composer-tools' }, [attachButton, picker, el('div', { class: 'row' }, [sendButton, stopButton])])]);
  // Brings the composer and the newest message on screen without moving the page more than needed.
  const revealChat = (): void => composerBox.scrollIntoView({ block: 'nearest' });

  const chatCard = el('section', { class: 'card chat-card' }, [
    el('div', { class: 'chat-bar' }, [title, el('div', { class: 'chat-bar-actions' }, [modelButton, ...barActions])]),
    log,
    composerBox,
    status,
  ]);

  const describeModel = (): string => {
    if (settings.backend === 'remote') {
      const preset = presetFor(settings.remoteUrl);
      if (!settings.remoteModel) return 'Set up an online API';
      return preset ? `${preset.name.replace(/ \(.*\)$/, '')} · ${settings.remoteModel}` : settings.remoteModel;
    }
    if (loadingModel) return progress || 'Loading the model…';
    return model?.name ?? 'Choose a model';
  };

  const persistSettings = (patch: Partial<ChatSettings>): void => {
    settings = { ...settings, ...patch };
    if (canEdit) void saveSettings(userId, settings).catch((error: unknown) => setStatus(status, 'error', chatErrorMessage(error)));
    updateControls();
  };

  const createEngine = (): ModelPanel =>
    modelPanel({
      client,
      canEdit,
      settings: () => settings,
      apiKey: () => apiKey,
      saveSettings: persistSettings,
      saveApiKey: async (key) => {
        apiKey = key.trim();
        await saveApiKey(userId, apiKey);
      },
      onLoaded: (next) => {
        model = next;
        modelDialog?.close();
        updateControls();
        composer.focus();
      },
      onBusy: (busy) => {
        loadingModel = busy;
        updateControls();
      },
      onProgress: (text) => {
        progress = text;
        modelLabel.textContent = describeModel();
      },
    });

  const openModelDialog = (): void => {
    if (!engine || generating) return;
    modelDialog = openDialog({ title: 'Model', body: [engine.element], wide: true, onClose: () => (modelDialog = null) });
    engine.activate();
  };

  const updateControls = (): void => {
    const busy = generating || loadingModel;
    sendButton.hidden = generating;
    stopButton.hidden = !generating;
    sendButton.disabled = !canEdit || loadingModel;
    attachButton.disabled = !canEdit || busy;
    composer.disabled = !canEdit;
    barActions.forEach((action) => (action.disabled = busy));
    deleteButton.disabled = busy || !canEdit || activeId === null;
    // A reply and a model load share one worker, so the model picker waits while a reply streams.
    modelButton.disabled = generating;
    sidebar.inert = busy;
    modelLabel.textContent = describeModel();
    modelButton.classList.toggle('needs-model', settings.backend === 'local' && !model && !loadingModel);
    picker.accept = settings.backend === 'remote' || model?.vision ? `${DOCUMENT_ACCEPT},${VISION_ACCEPT}` : DOCUMENT_ACCEPT;
  };

  const generation = (): GenerationSettings => normaliseSettings(settings);

  const showSettings = (): void => {
    const systemPrompt = el('textarea', { class: 'input', attrs: { name: 'systemPrompt', rows: 4, 'aria-label': 'System prompt' } });
    systemPrompt.value = settings.systemPrompt;
    const temperature = el('input', { class: 'input', attrs: { name: 'temperature', type: 'number', min: 0, max: 2, step: 0.1, value: settings.temperature } });
    const maxTokens = el('input', { class: 'input', attrs: { name: 'maxTokens', type: 'number', min: 16, max: 4096, step: 16, value: settings.maxTokens } });
    openFormDialog({
      title: 'Chat settings',
      body: [
        field('System prompt', systemPrompt, 'Tells the model how to behave. Leave it empty to send none.'),
        el('div', { class: 'grid-2' }, [field('Temperature', temperature, '0 to 2. Lower is more focused.'), field('Maximum reply length', maxTokens, 'In tokens, 16 to 4096.')]),
      ],
      submitLabel: canEdit ? 'Save' : 'Close',
      onSubmit: () => {
        if (canEdit) persistSettings(normaliseSettings({ systemPrompt: systemPrompt.value, temperature: temperature.valueAsNumber, maxTokens: maxTokens.valueAsNumber }));
        return true;
      },
    });
  };

  // Conversation list
  const renderList = (): void => {
    if (list.isLoading) return replaceChildren(listRegion, [loadingState('Loading chats')]);
    if (list.errorMessage) return replaceChildren(listRegion, [errorState(list.errorMessage, () => void loadList())]);
    if (list.items.length === 0) return replaceChildren(listRegion, [el('p', { class: 'muted small', text: 'Your chats appear here and sync to your other devices.' })]);
    replaceChildren(listRegion, [
      el(
        'ul',
        { class: 'chat-conversations' },
        list.items.map((item) =>
          el('li', {}, [
            el('button', { class: 'chat-conversation', attrs: { type: 'button', 'aria-current': item.id === activeId ? 'true' : undefined }, on: { click: () => {
              sidebar.classList.remove('is-open');
              listToggle.setAttribute('aria-expanded', 'false');
              openConversation(item.id);
              revealChat();
            } } }, [
              el('span', { class: 'chat-conversation-title', text: item.title }),
              el('span', { class: 'cell-meta', text: relativeTime(item.updatedAt) }),
            ]),
          ]),
        ),
      ),
    ]);
  };

  const setList = (patch: Partial<ListState>): void => {
    list = { ...list, ...patch };
    listToggle.textContent = list.items.length > 0 ? `Chats (${list.items.length})` : 'Chats';
    renderList();
  };

  const loadList = async (): Promise<void> => {
    try {
      setList({ items: newestFirst(ownedBy(await conversations.list(), userId)), isLoading: false, errorMessage: null });
    } catch (error) {
      setList({ isLoading: false, errorMessage: chatErrorMessage(error) });
    }
  };

  // Messages
  const view = (message: StoredMessage): MessageView => ({ role: message.role, content: message.content, attachments: message.attachments, stopped: message.stopped });

  const renderLog = (): void => {
    if (history.length > 0) {
      replaceChildren(log, history.map((message) => messageElement(view(message), false, false)));
      log.scrollTop = log.scrollHeight;
      return;
    }
    const ready = settings.backend === 'remote' || model !== null;
    replaceChildren(log, [
      emptyState({
        icon: 'message',
        title: ready ? 'Start a chat' : 'Choose a model to start',
        text: ready ? 'Type a message below.' : 'Run a model in this browser, or use an online API.',
        action: ready ? undefined : button({ label: 'Choose a model', icon: 'chip', variant: 'primary', onClick: () => openModelDialog() }),
      }),
    ]);
  };

  const loadHistory = async (): Promise<void> => {
    const id = activeId;
    const loaded = id ? messagesOf(await messages.list(), id) : [];
    // The user may have opened another chat while the list loaded.
    if (id !== activeId) return;
    history = loaded;
    renderLog();
  };

  const openConversation = (id: string | null): void => {
    if (generating) return;
    activeId = id;
    history = [];
    renderLog();
    title.textContent = list.items.find((item) => item.id === id)?.title ?? 'New chat';
    setStatus(status, 'muted', '');
    renderList();
    updateControls();
    void loadHistory();
  };

  const showReply = (content: string, streaming: boolean, stopped = false): void => {
    cancelAnimationFrame(frame);
    const paint = (): void => {
      const last = log.lastElementChild;
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;
      const next = messageElement({ role: 'assistant', content, attachments: [], stopped }, streaming, last?.querySelector('details')?.open ?? false);
      if (last?.classList.contains('chat-assistant') && last.classList.contains('is-streaming')) last.replaceWith(next);
      else log.append(next);
      next.classList.toggle('is-streaming', streaming);
      if (nearBottom) log.scrollTop = log.scrollHeight;
    };
    if (streaming) frame = requestAnimationFrame(paint);
    else paint();
  };

  // Attachments
  const renderFiles = (): void => {
    replaceChildren(
      files,
      attachments.map((file) =>
        el('li', { class: 'tag chat-file' }, [
          el('span', { text: `${file.name} · ${formatBytes(file.bytes)}` }),
          el('button', { class: 'chat-file-remove', attrs: { type: 'button', 'aria-label': `Remove ${file.name}` }, on: { click: () => {
            attachments = attachments.filter((entry) => entry.id !== file.id);
            renderFiles();
          } } }, ['×']),
        ]),
      ),
    );
  };

  picker.addEventListener('change', () => void addFiles([...(picker.files ?? [])]));

  const addFiles = async (chosen: readonly File[]): Promise<void> => {
    picker.value = '';
    setStatus(status, 'muted', 'Reading the files…');
    attachButton.disabled = true;
    try {
      for (const file of chosen) attachments = [...attachments, await createAttachment(file)];
      setStatus(status, 'muted', '');
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    } finally {
      renderFiles();
      updateControls();
    }
  };

  // Sending
  const remoteBackend = async (): Promise<ChatBackend | string> => {
    if (endpointProblem(settings.remoteUrl) || !settings.remoteModel) return 'Set up the online API first. Select the model button.';
    const preset = presetFor(settings.remoteUrl);
    if (preset?.needsKey && !apiKey) return `${preset.name} needs an API key. Add it with the model button.`;
    if (!preset?.relay) return { kind: 'remote', url: settings.remoteUrl, model: settings.remoteModel, apiKey, relay: null };
    // Relayed services go through the sync Worker, so they need its address and the current session.
    const config = await loadApiConfig();
    const token = getSession()?.token;
    if (!config || !token) return 'Sign in to the sync server to use this service.';
    return { kind: 'remote', url: settings.remoteUrl, model: settings.remoteModel, apiKey, relay: { provider: preset.relay, url: `${config.baseUrl}/${RELAY_PATH}`, sessionToken: token } };
  };

  const backendFor = async (): Promise<ChatBackend | string> => {
    if (settings.backend === 'remote') return remoteBackend();
    if (!model) return 'Choose a model first. Select the model button.';
    const needsVision = attachments.some((file) => file.images.length > 0);
    return needsVision && !model.vision ? 'This model cannot read images or video. Choose a vision model, or remove those files.' : { kind: 'local' };
  };

  const ensureConversation = async (text: string, modelName: string): Promise<string> => {
    if (activeId) return activeId;
    const created = await conversations.save({ title: conversationTitle(text || attachments[0]?.name || ''), modelName });
    activeId = created.id;
    title.textContent = created.title;
    return created.id;
  };

  const send = async (): Promise<void> => {
    const text = composer.value.trim();
    if ((!text && attachments.length === 0) || generating || loadingModel || !canEdit) return;
    generating = true;
    cancelRequested = false;
    updateControls();
    let backend: ChatBackend | string;
    try {
      backend = await backendFor();
    } catch (error) {
      backend = chatErrorMessage(error);
    }
    if (typeof backend === 'string' || cancelRequested) {
      generating = false;
      updateControls();
      return setStatus(status, typeof backend === 'string' ? 'error' : 'muted', typeof backend === 'string' ? backend : 'Stopped.');
    }
    const current = generation();
    const modelName = backend.kind === 'remote' ? backend.model : (model?.name ?? '');
    const sending = attachments;
    const earlier = history;
    try {
      const conversationId = await ensureConversation(text, modelName);
      const documents = sending.flatMap((file) => (file.text === null ? [] : [{ name: file.name, text: file.text }]));
      const userMessage = await messages.save({ conversationId, seq: nextSeq(earlier), role: 'user', content: storedText(text), attachments: sending.map(({ name, kind }) => ({ name, kind })), stopped: false });
      if (documents.length > 0) sessionDocuments.set(userMessage.id, documents);
      history = [...earlier, userMessage];
      attachments = [];
      composer.value = '';
      renderFiles();
      renderLog();
      showReply('', true);
      revealChat();
      setStatus(status, 'muted', 'Generating…');
      const images = sending.flatMap((file) => file.images);
      const remoteTurns: RemoteTurn[] = appendUserTurn(promptTurns(current, historyTurns(earlier, sessionDocuments)), withDocuments(text, documents), images);
      let reply = '';
      let outcome: 'done' | 'stopped' | 'failed' = 'done';
      try {
        outcome = await client.chat(remoteTurns, current.temperature, current.maxTokens, backend, (token) => {
          reply += token;
          showReply(reply, true);
        });
        setStatus(status, 'muted', outcome === 'stopped' ? 'Stopped.' : '');
      } catch (error) {
        outcome = 'failed';
        setStatus(status, 'error', chatErrorMessage(error));
      }
      cancelAnimationFrame(frame);
      log.querySelector('.is-streaming')?.remove();
      if (reply) {
        const saved = await messages.save({ conversationId, seq: nextSeq(history), role: 'assistant', content: storedText(reply), attachments: [], stopped: outcome !== 'done' });
        history = [...history, saved];
        showReply(reply, false, saved.stopped);
      }
      await conversations.save({ title: title.textContent || 'New chat', modelName }, conversationId);
      await loadList();
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    } finally {
      generating = false;
      updateControls();
      revealChat();
    }
  };

  composer.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
  });

  const showPrompts = (): void =>
    openPromptLibrary({
      canEdit,
      userId,
      draft: composer.value,
      onInsert: (text) => {
        composer.value = composer.value ? `${composer.value}\n\n${text}` : text;
        composer.focus();
      },
      onUseAsSystem: (text) => {
        persistSettings({ systemPrompt: text });
        setStatus(status, 'ok', 'System prompt updated.');
      },
    });

  const downloadTranscript = (): void => {
    if (history.length === 0) return setStatus(status, 'muted', 'There is nothing to download yet.');
    const name = title.textContent || 'chat';
    downloadBlob(new Blob([transcriptMarkdown(name, historyTurns(history))], { type: 'text/markdown' }), `${fileSlug(name)}.md`);
  };

  const removeConversation = async (): Promise<void> => {
    const id = activeId;
    if (!id || !(await confirmAction('Delete this chat?', 'This removes the chat and its messages from all your devices.', 'Delete'))) return;
    try {
      await deleteConversation(id);
      openConversation(null);
      await loadList();
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
  };

  // Sync from other devices
  const stopChanges = onDataChange((collection, source) => {
    if (source !== 'remote' || !COLLECTIONS.includes(collection)) return;
    void loadList();
    if (!generating && collection === CHAT_COLLECTIONS.messages) void loadHistory();
  });

  const start = async (): Promise<void> => {
    try {
      [settings, apiKey] = await Promise.all([loadSettings(userId), loadApiKey(userId)]);
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
    // The user may have left Chat while the settings loaded.
    if (disposed) return;
    // The model panel reads the saved backend and endpoint, so it is built after they load. It opens in a dialog.
    engine = createEngine();
    root.append(
      el('div', { class: 'module-header' }, [pageHeader({ title: 'Chat', subtitle: 'Chat with a model in this browser or an online API.' })]),
      el('div', { class: 'chat-layout' }, [sidebar, el('div', { class: 'chat-main' }, [chatCard])]),
    );
    updateControls();
    renderLog();
    await loadList();
  };

  void start();
  return () => {
    disposed = true;
    stopChanges();
    cancelAnimationFrame(frame);
    modelDialog?.close();
    client.dispose();
    root.replaceChildren();
  };
}
