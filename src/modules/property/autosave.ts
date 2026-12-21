import { el } from '../../core/dom';

const SAVE_DELAY_MS = 500;

export interface Autosave<T> {
  readonly get: () => T;
  readonly set: (next: T) => void;
  readonly flush: () => void;
  readonly status: HTMLParagraphElement;
}

// Keeps the latest value in memory and writes it after a short pause in typing.
export function autosave<T>(initial: T, persist: (value: T) => Promise<void>, name: string): Autosave<T> {
  let value = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // True from an edit until it is saved, so a failed save is tried again when the view closes.
  let unsaved = false;
  const status = el('p', { class: 'tool-status', attrs: { 'aria-live': 'polite' } });
  const save = async (): Promise<void> => {
    timer = undefined;
    const saving = value;
    try {
      await persist(saving);
      if (value === saving) unsaved = false;
      status.dataset.tone = 'ok';
      status.textContent = 'All changes saved on this device';
    } catch (error) {
      console.error(`Property ${name} failed to save`, error);
      status.dataset.tone = 'error';
      status.textContent = `Unable to save the ${name}. Please try again.`;
    }
  };
  return {
    get: () => value,
    set: (next) => {
      value = next;
      unsaved = true;
      status.dataset.tone = '';
      status.textContent = 'Saving';
      clearTimeout(timer);
      timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    },
    flush: () => {
      if (!unsaved) return;
      clearTimeout(timer);
      void save();
    },
    status,
  };
}
