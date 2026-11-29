import { el, replaceChildren } from '../../core/dom';
import type { Entity } from '../../core/repository';
import { button, confirmAction, errorState, field, formValue, loadingState, openFormDialog } from '../../core/ui';
import { byName, ownedBy, prompts } from './data';
import { chatErrorMessage, setStatus, statusLine } from './status';
import type { SavedPrompt } from './types';

export interface PromptLibraryOptions {
  readonly canEdit: boolean;
  readonly userId: string;
  readonly draft: string;
  readonly onInsert: (text: string) => void;
  readonly onUseAsSystem: (text: string) => void;
}

export function openPromptLibrary(options: PromptLibraryOptions): void {
  const listRegion = el('div', { class: 'stack' });
  const status = statusLine();
  const name = el('input', { class: 'input', attrs: { name: 'name', type: 'text', maxlength: 80, required: true, autocomplete: 'off', placeholder: 'For example: Summarise in 3 bullets' } });
  const content = el('textarea', { class: 'input', attrs: { name: 'content', rows: 4, required: true, placeholder: 'The prompt text' } });
  content.value = options.draft;

  const row = (prompt: Entity<SavedPrompt>, dialog: HTMLDialogElement): HTMLElement =>
    el('li', { class: 'chat-prompt' }, [
      el('div', {}, [el('div', { class: 'cell-title', text: prompt.name }), el('div', { class: 'cell-meta chat-prompt-text', text: prompt.content })]),
      el('div', { class: 'row' }, [
        button({ label: 'Insert', variant: 'ghost', onClick: () => {
          options.onInsert(prompt.content);
          dialog.close();
        } }),
        button({ label: 'Use as system prompt', variant: 'ghost', disabled: !options.canEdit, onClick: () => {
          options.onUseAsSystem(prompt.content);
          dialog.close();
        } }),
        button({ label: `Delete ${prompt.name}`, icon: 'trash', iconOnly: true, variant: 'ghost', disabled: !options.canEdit, onClick: () => void remove(prompt, dialog) }),
      ]),
    ]);

  const load = async (dialog: HTMLDialogElement): Promise<void> => {
    replaceChildren(listRegion, [loadingState('Loading prompts')]);
    try {
      const saved = byName(ownedBy(await prompts.list(), options.userId));
      if (saved.length === 0) return replaceChildren(listRegion, [el('p', { class: 'muted small', text: 'No saved prompts yet. Save one below to reuse it in any chat.' })]);
      replaceChildren(listRegion, [el('ul', { class: 'chat-prompts' }, saved.map((prompt) => row(prompt, dialog)))]);
    } catch (error) {
      replaceChildren(listRegion, [errorState(chatErrorMessage(error), () => void load(dialog))]);
    }
  };

  const remove = async (prompt: Entity<SavedPrompt>, dialog: HTMLDialogElement): Promise<void> => {
    if (!(await confirmAction(`Delete ${prompt.name}?`, 'This removes the prompt from all your devices.', 'Delete'))) return;
    try {
      await prompts.remove(prompt.id);
      setStatus(status, 'ok', `Deleted ${prompt.name}.`);
    } catch (error) {
      setStatus(status, 'error', chatErrorMessage(error));
    }
    await load(dialog);
  };

  const dialog = openFormDialog({
    title: 'Prompts',
    body: [
      listRegion,
      options.canEdit && el('h3', { class: 'section-title', text: 'Save a prompt' }),
      options.canEdit && field('Name', name),
      options.canEdit && field('Prompt', content),
      status,
    ],
    submitLabel: 'Save prompt',
    onSubmit: async (form) => {
      if (!options.canEdit) return true;
      try {
        await prompts.save({ name: formValue(form, 'name'), content: content.value.trim() });
        name.value = '';
        content.value = '';
        setStatus(status, 'ok', 'Saved.');
      } catch (error) {
        setStatus(status, 'error', chatErrorMessage(error));
      }
      await load(dialog);
      return false;
    },
  });
  void load(dialog);
}
