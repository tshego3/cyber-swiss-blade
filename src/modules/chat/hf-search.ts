import { el, replaceChildren } from '../../core/dom';
import { formatBytes } from '../../core/format';
import { isHttpError } from '../../core/http';
import { button, errorState, loadingState } from '../../core/ui';
import type { CatalogModel } from './catalog';
import { modelFiles, searchModels, toCatalogModel, type HfModelFiles, type HfRepo } from './huggingface';

export interface HfSearchOptions {
  readonly onChoose: (model: CatalogModel) => void;
}

type SearchState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading'; readonly label: string }
  | { readonly kind: 'error'; readonly message: string; readonly retry: () => void }
  | { readonly kind: 'repos'; readonly repos: readonly HfRepo[] }
  | { readonly kind: 'files'; readonly detail: HfModelFiles };

const compact = new Intl.NumberFormat(undefined, { notation: 'compact' });

function failureMessage(error: unknown): string {
  if (isHttpError(error) && error.type === 'network') return 'Network error. Please check your connection.';
  console.error('Hugging Face request failed', error);
  return 'Unable to load results from Hugging Face.';
}

export function huggingFaceSearch(options: HfSearchOptions): HTMLElement {
  let state: SearchState = { kind: 'idle' };
  let controller: AbortController | null = null;
  const query = el('input', { class: 'input', attrs: { type: 'search', placeholder: 'Search GGUF models, for example qwen3 or gemma', 'aria-label': 'Search Hugging Face', autocomplete: 'off' } });
  const results = el('div', { class: 'stack' });

  const setState = (next: SearchState): void => {
    state = next;
    render();
  };

  const run = async <T>(label: string, task: (signal: AbortSignal) => Promise<T>, retry: () => void): Promise<T | null> => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    setState({ kind: 'loading', label });
    try {
      return await task(current.signal);
    } catch (error) {
      if (!current.signal.aborted) setState({ kind: 'error', message: failureMessage(error), retry });
      return null;
    }
  };

  const search = async (): Promise<void> => {
    const text = query.value.trim();
    if (!text) return setState({ kind: 'idle' });
    const repos = await run('Searching Hugging Face', (signal) => searchModels(text, signal), () => void search());
    if (repos) setState({ kind: 'repos', repos });
  };

  const openRepo = async (repo: string): Promise<void> => {
    const detail = await run('Loading the file list', (signal) => modelFiles(repo, signal), () => void openRepo(repo));
    if (detail) setState({ kind: 'files', detail });
  };

  const repoList = (repos: readonly HfRepo[]): HTMLElement => {
    if (repos.length === 0) return el('p', { class: 'muted small', text: 'No GGUF models match this search.' });
    return el(
      'ul',
      { class: 'chat-repos' },
      repos.map((repo) =>
        el('li', {}, [
          el('button', { class: 'chat-repo', attrs: { type: 'button' }, on: { click: () => void openRepo(repo.id) } }, [
            el('span', { class: 'cell-title', text: repo.id }),
            el('span', { class: 'cell-meta', text: `${compact.format(repo.downloads)} downloads${repo.gated ? ' · Needs a Hugging Face login' : ''}` }),
          ]),
        ]),
      ),
    );
  };

  const fileList = (detail: HfModelFiles): HTMLElement => {
    const [projector] = detail.projectors;
    const vision = el('input', { attrs: { type: 'checkbox', checked: projector !== undefined } });
    const rows = detail.models.map((option) =>
      el('tr', {}, [
        el('td', {}, [el('div', { class: 'cell-title', text: option.name }), el('div', { class: 'cell-meta', text: `${formatBytes(option.bytes)}${option.files.length > 1 ? ` · ${option.files.length} parts` : ''}` })]),
        el('td', { class: 'cell-actions' }, [
          button({
            label: 'Download',
            icon: 'download',
            disabled: detail.gated,
            onClick: () => options.onChoose(toCatalogModel(detail, option, vision.checked && projector ? projector : null)),
          }),
        ]),
      ]),
    );
    return el('div', { class: 'stack' }, [
      el('div', { class: 'row' }, [
        button({ label: 'Back to results', icon: 'chevron-left', variant: 'ghost', onClick: () => void search() }),
        el('a', { class: 'small', text: detail.repo, attrs: { href: `https://huggingface.co/${detail.repo}`, target: '_blank', rel: 'noopener noreferrer' } }),
      ]),
      detail.gated && el('p', { class: 'tool-status', attrs: { 'data-tone': 'error' }, text: 'This model needs a Hugging Face login, which this app does not support.' }),
      projector && el('label', { class: 'check' }, [vision, el('span', { text: `Include the vision projector (${formatBytes(projector.bytes)}) so the model can read images` })]),
      rows.length === 0
        ? el('p', { class: 'muted small', text: 'This repository has no GGUF model files.' })
        : el('div', { class: 'card table-card' }, [el('table', { class: 'data-table' }, [el('tbody', {}, rows)])]),
      el('p', { class: 'muted small', text: `Licence: ${detail.licence}. Check it on the model page before you use the model.` }),
    ]);
  };

  const render = (): void => {
    if (state.kind === 'idle') return replaceChildren(results, []);
    if (state.kind === 'loading') return replaceChildren(results, [loadingState(state.label)]);
    if (state.kind === 'error') return replaceChildren(results, [errorState(state.message, state.retry)]);
    replaceChildren(results, [state.kind === 'repos' ? repoList(state.repos) : fileList(state.detail)]);
  };

  const form = el('form', { class: 'row chat-search', on: { submit: (event) => {
    event.preventDefault();
    void search();
  } } }, [query, button({ label: 'Search', icon: 'search', type: 'submit' })]);

  return el('div', { class: 'stack' }, [el('h3', { class: 'section-title', text: 'Search Hugging Face' }), form, results]);
}
