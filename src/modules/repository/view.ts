import './repository.css';
import { listRecords, onDataChange } from '../../core/db';
import { el, replaceChildren } from '../../core/dom';
import { getJson, isHttpError } from '../../core/http';
import type { Entity } from '../../core/repository';
import type { ModuleContext, Unmount } from '../../core/types';
import {
  button,
  confirmAction,
  copyToClipboard,
  emptyState,
  errorState,
  field,
  formValue,
  loadingState,
  moduleHeader,
  openFormDialog,
  toast,
} from '../../core/ui';
import {
  KIND_SPECS,
  REPOSITORIES,
  countText,
  hasImported,
  importMarkerId,
  imports,
  pageOf,
  importAddress,
  importRecords,
  importSummary,
  isRepositoryKind,
  matchesSearch,
  newestFirst,
  ownedBy,
  parseServerList,
  type ParsedImport,
  recordText,
  recordTitle,
  validateRecord,
} from './data';
import { IMPORT_COLLECTION, REPOSITORY_COLLECTIONS, REPOSITORY_KINDS, type RepositoryKind, type TextRecord } from './types';

const DEFAULT_SERVER = 'https://repository-manager-server.netlify.app';

interface ListState {
  readonly records: readonly Entity<TextRecord>[];
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
}

export function mount(root: HTMLElement, context: ModuleContext): Unmount {
  const [section] = context.path;
  const kind: RepositoryKind = isRepositoryKind(section) ? section : 'notes';
  const spec = KIND_SPECS[kind];
  const repository = REPOSITORIES[kind];
  const userId = context.user?.id ?? '';
  let state: ListState = { records: [], isLoading: true, errorMessage: null };
  let search = '';
  let page = 0;
  let imported = true;
  // During an import each saved record fires a data change. The list loads one time at the end instead.
  let importing = false;
  let loadTicket = 0;
  const dialogs = new Set<HTMLDialogElement>();
  const results = el('div');

  const track = (dialog: HTMLDialogElement): void => {
    dialogs.add(dialog);
    dialog.addEventListener('close', () => dialogs.delete(dialog));
  };

  const load = async (): Promise<void> => {
    // A slow load that ends after a newer one must not replace the newer list.
    const ticket = ++loadTicket;
    let next: ListState;
    try {
      next = { records: newestFirst(ownedBy(await repository.list(), userId)), isLoading: false, errorMessage: null };
    } catch (error) {
      console.error('Repository failed to load', error);
      next = { ...state, isLoading: false, errorMessage: `Unable to load ${spec.label.toLowerCase()}.` };
    }
    if (ticket !== loadTicket) return;
    state = next;
    render();
  };

  const render = (): void => {
    if (state.isLoading) return replaceChildren(results, [loadingState(`Loading ${spec.label.toLowerCase()}`)]);
    if (state.errorMessage) return replaceChildren(results, [errorState(state.errorMessage, () => void load())]);
    if (state.records.length === 0) {
      return replaceChildren(results, [
        emptyState({
          icon: 'folder',
          title: `No ${spec.label.toLowerCase()} yet`,
          text: context.canEdit && !imported ? `${spec.emptyText} Add one, or import them from a Repository Manager server.` : spec.emptyText,
        }),
      ]);
    }
    const shown = state.records.filter((record) => matchesSearch(record, spec, search));
    if (shown.length === 0) return replaceChildren(results, [el('p', { class: 'muted', text: `No ${spec.label.toLowerCase()} match "${search.trim()}".` })]);
    const current = pageOf(shown, page);
    page = current.index;
    const total = shown.length === state.records.length ? countText(shown.length, spec) : `${shown.length} of ${countText(state.records.length, spec)}`;
    replaceChildren(results, [
      el('p', { class: 'muted small repository-count', text: current.count > 1 ? `${current.first} to ${current.last} of ${total}` : total }),
      el('div', { class: 'card table-card' }, [
        el('table', { class: 'data-table repository-table' }, [
          el('thead', {}, [el('tr', {}, [...spec.fields.map((item) => el('th', { attrs: { scope: 'col' }, text: item.label })), el('th', { class: 'cell-actions', attrs: { scope: 'col' } }, [el('span', { class: 'visually-hidden', text: 'Actions' })])])]),
          el('tbody', {}, current.items.map((record) => recordRow(record))),
        ]),
      ]),
      current.count > 1 && pager(current.index, current.count),
    ]);
  };

  const goTo = (next: number): void => {
    page = next;
    render();
    results.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const pager = (index: number, count: number): HTMLElement =>
    el('nav', { class: 'repository-pager', attrs: { 'aria-label': `Pages of ${spec.plural}` } }, [
      button({ label: 'Previous page', icon: 'chevron-left', iconOnly: true, variant: 'ghost', disabled: index === 0, onClick: () => goTo(index - 1) }),
      el('span', { class: 'muted small', attrs: { 'aria-live': 'polite' }, text: `Page ${index + 1} of ${count}` }),
      button({ label: 'Next page', icon: 'chevron-right', iconOnly: true, variant: 'ghost', disabled: index === count - 1, onClick: () => goTo(index + 1) }),
    ]);

  const recordRow = (record: Entity<TextRecord>): HTMLTableRowElement => {
    const title = recordTitle(record, spec) || spec.singular;
    return el('tr', {}, [
      ...spec.fields.map((item) => el('td', { class: item.multiline ? 'repository-text' : 'repository-line', attrs: { 'data-label': item.label } }, [el('span', { class: 'repository-value', text: record[item.key] ?? '' })])),
      el('td', { class: 'cell-actions' }, [
        el('div', { class: 'row repository-actions' }, [
          button({ label: `Copy ${title}`, icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyRecord(record) }),
          context.canEdit && button({ label: `Edit ${title}`, icon: 'edit', iconOnly: true, variant: 'ghost', onClick: () => openEditor(record) }),
          context.canEdit && button({ label: `Delete ${title}`, icon: 'trash', iconOnly: true, variant: 'ghost', onClick: () => void remove(record, title) }),
        ]),
      ]),
    ]);
  };

  const copyRecord = async (record: TextRecord): Promise<void> => {
    try {
      await copyToClipboard(recordText(record, spec));
      toast('Copied.', 'success');
    } catch {
      toast('The browser did not allow the copy.', 'error');
    }
  };

  const remove = async (record: Entity<TextRecord>, title: string): Promise<void> => {
    if (!(await confirmAction(`Delete ${spec.singular}`, `Delete "${title}"? This removes it from all your devices.`, 'Delete'))) return;
    try {
      await repository.remove(record.id);
    } catch (error) {
      console.error('Delete failed', error);
      toast(`Unable to delete the ${spec.singular}. Please try again.`, 'error');
    }
  };

  const openEditor = (record?: Entity<TextRecord>): void => {
    const status = el('p', { class: 'tool-status', attrs: { role: 'status' } });
    const controls = spec.fields.map((item) => {
      const attrs = { name: item.key, required: true, maxlength: item.maxLength, autocomplete: 'off', spellcheck: item.multiline ? 'true' : 'false' };
      const control = item.multiline ? el('textarea', { class: 'input repository-input', attrs: { ...attrs, rows: 6 } }) : el('input', { class: 'input', attrs: { ...attrs, type: 'text' } });
      control.value = record?.[item.key] ?? '';
      return field(item.label, control);
    });
    track(openFormDialog({
      title: record ? `Edit ${spec.singular}` : `New ${spec.singular}`,
      submitLabel: record ? 'Save' : `Add ${spec.singular}`,
      body: [...controls, status],
      onSubmit: async (form) => {
        const values: TextRecord = Object.fromEntries(spec.fields.map((item) => [item.key, item.multiline ? rawValue(form, item.key) : formValue(form, item.key)]));
        const problem = validateRecord(values, spec);
        if (problem) {
          status.dataset.tone = 'error';
          status.textContent = problem;
          return false;
        }
        try {
          await repository.save(values, record?.id);
          return true;
        } catch (error) {
          console.error('Save failed', error);
          status.dataset.tone = 'error';
          status.textContent = `Unable to save the ${spec.singular}. Please try again.`;
          return false;
        }
      },
    }));
  };

  const searchInput = el('input', { class: 'input', attrs: { type: 'search', placeholder: `Search ${spec.label.toLowerCase()}`, 'aria-label': `Search ${spec.label.toLowerCase()}`, autocomplete: 'off' } });
  searchInput.addEventListener('input', () => {
    search = searchInput.value;
    page = 0;
    render();
  });

  // The import is a one-time move: the button goes away when it is done, on every device of the user.
  const importSlot = el('span', { class: 'repository-import-slot' });
  const refreshImport = async (): Promise<void> => {
    imported = !context.canEdit || (await hasImported(userId).catch(() => false));
    if (!state.isLoading) render();
    replaceChildren(importSlot, imported ? [] : [button({ label: 'Import', icon: 'download', variant: 'secondary', onClick: () => openImport(userId, importHooks) })]);
  };
  const importHooks: ImportHooks = {
    track,
    start: () => (importing = true),
    end: () => {
      importing = false;
      void load();
    },
  };
  const actions = context.canEdit ? [importSlot, button({ label: `New ${spec.singular}`, icon: 'plus', variant: 'primary', onClick: () => openEditor() })] : [];
  root.append(
    moduleHeader(
      { title: 'Repository manager', subtitle: 'Notes, links, and tracks. Only you can see them.', actions },
      'Repository sections',
      REPOSITORY_KINDS.map((item) => ({ label: KIND_SPECS[item].label, href: item === 'notes' ? '#/repository' : `#/repository/${item}`, active: item === kind })),
    ),
    el('div', { class: 'toolbar' }, [searchInput]),
    results,
  );
  render();
  void load();
  void refreshImport();
  const stop = onDataChange((collection) => {
    if (collection === REPOSITORY_COLLECTIONS[kind] && !importing) void load();
    if (collection === IMPORT_COLLECTION) void refreshImport();
  });
  return () => {
    stop();
    for (const dialog of dialogs) dialog.close();
    root.replaceChildren();
  };
}

interface ImportHooks {
  readonly track: (dialog: HTMLDialogElement) => void;
  readonly start: () => void;
  readonly end: () => void;
}

// formValue trims the text. A note keeps its leading spaces and line breaks.
function rawValue(form: HTMLFormElement, name: string): string {
  const control = form.elements.namedItem(name);
  return control instanceof HTMLTextAreaElement ? control.value.replace(/\s+$/, '') : '';
}

function openImport(userId: string, hooks: ImportHooks): void {
  const address = el('input', {
    class: 'input',
    attrs: { name: 'address', type: 'url', required: true, autocomplete: 'url', spellcheck: 'false', placeholder: DEFAULT_SERVER, value: DEFAULT_SERVER },
  });
  const status = el('p', { class: 'tool-status', attrs: { role: 'status' } });
  const setStatus = (tone: 'muted' | 'ok' | 'error', text: string): void => {
    status.dataset.tone = tone;
    status.textContent = text;
  };
  let running = false;
  // Closing the dialog (or leaving the page) stops the import before it saves anything more.
  const controller = new AbortController();
  const dialog = openFormDialog({
    title: 'Import from a Repository Manager server',
    submitLabel: 'Import',
    body: [
      el('p', { class: 'muted small', text: 'The app reads the notes, nexuses, and vibrations of the server (GET /api/notes, /api/nexuses, and /api/vibrations). It does not change the server.' }),
      field('Server address', address, 'The server must allow requests from this website (CORS).'),
      el('p', { class: 'muted small', text: 'You can import one time. If one list fails, the app imports nothing and you can try again. After the import, the Import button goes away on all your devices.' }),
      status,
    ],
    onSubmit: async (form) => {
      if (running) return false;
      const baseUrl = formValue(form, 'address');
      const problem = importAddress(baseUrl, 'notes');
      if ('problem' in problem) {
        setStatus('error', problem.problem);
        return false;
      }
      running = true;
      hooks.start();
      try {
        if (await hasImported(userId)) {
          toast('The import is already done.', 'info');
          return true;
        }
        // Read all three lists first, so a failure imports nothing.
        const lists: { readonly kind: RepositoryKind; readonly parsed: ParsedImport }[] = [];
        for (const kind of REPOSITORY_KINDS) {
          setStatus('muted', `Reading ${KIND_SPECS[kind].plural}…`);
          const result = await readKind(baseUrl, kind, userId, controller.signal);
          if (typeof result === 'string') {
            setStatus('error', `${KIND_SPECS[kind].label}: ${result} Nothing was imported.`);
            return false;
          }
          lists.push({ kind, parsed: result });
        }
        // An empty import must not use up the one-time import.
        if (lists.every(({ parsed }) => parsed.records.length === 0)) {
          const skipped = lists.reduce((sum, { parsed }) => sum + parsed.invalid + parsed.tooLong, 0);
          setStatus('error', skipped > 0 ? `The server sent no records that can be imported (${skipped} skipped). Nothing was imported.` : 'The server sent no records. Nothing was imported.');
          return false;
        }
        setStatus('muted', 'Saving…');
        const lines: string[] = [];
        for (const { kind, parsed } of lists) {
          if (controller.signal.aborted) return false;
          const knownIds = new Set((await listRecords(REPOSITORIES[kind].collection)).map((record) => record.id));
          lines.push(`${KIND_SPECS[kind].label}: ${importSummary(await importRecords(REPOSITORIES[kind], parsed, knownIds), KIND_SPECS[kind])}`);
        }
        await imports.save({ importedAt: new Date().toISOString(), source: baseUrl }, importMarkerId(userId));
        toast(`Import done. ${lines.join(' ')}`, 'success');
        return true;
      } catch (error) {
        if (controller.signal.aborted) return false;
        console.error('Import failed', error);
        setStatus('error', 'The import stopped. Please try again.');
        return false;
      } finally {
        running = false;
        hooks.end();
      }
    },
    onClose: () => controller.abort(),
  });
  hooks.track(dialog);
}

async function readKind(baseUrl: string, kind: RepositoryKind, userId: string, signal: AbortSignal): Promise<ParsedImport | string> {
  const target = importAddress(baseUrl, kind);
  if ('problem' in target) return target.problem;
  let json: unknown;
  try {
    json = await getJson(target.url, { signal });
  } catch (error) {
    if (isHttpError(error) && error.status === 404) return 'The server has no list here.';
    if (isHttpError(error) && error.type === 'network') return 'The server could not be reached. Check the address and its CORS settings.';
    if (isHttpError(error)) return error.message;
    throw error;
  }
  return parseServerList(json, KIND_SPECS[kind], userId) ?? 'The server did not send a list.';
}
