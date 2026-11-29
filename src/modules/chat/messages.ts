import { el } from '../../core/dom';
import { parseMarkdown } from '../../core/markdown/markdown';
import { externalHref, renderBlocks } from '../../core/markdown/render';
import { button, copyToClipboard } from '../../core/ui';
import { parseThinking } from './conversation';
import type { AttachmentNote, ChatRole } from './types';

export interface MessageView {
  readonly role: ChatRole;
  readonly content: string;
  readonly attachments: readonly AttachmentNote[];
  readonly stopped: boolean;
}

// Model output is untrusted: links open outside the app, images are never loaded, and headings get no IDs.
function markdown(text: string): HTMLElement {
  return el('div', { class: 'prose chat-prose' }, renderBlocks(parseMarkdown(text).blocks, { resolveHref: externalHref, headingIds: false, images: 'link' }));
}

function attachmentList(attachments: readonly AttachmentNote[]): HTMLElement | false {
  return attachments.length > 0 && el('ul', { class: 'chat-files', attrs: { 'aria-label': 'Attached files' } }, attachments.map((file) => el('li', { class: 'tag', text: file.name })));
}

export function messageElement(message: MessageView, streaming: boolean, thinkingOpen: boolean): HTMLElement {
  if (message.role === 'user') {
    return el('div', { class: 'chat-message chat-user' }, [attachmentList(message.attachments), message.content && el('p', { class: 'chat-text', text: message.content })]);
  }
  const parsed = parseThinking(message.content);
  return el('div', { class: 'chat-message chat-assistant' }, [
    parsed.thinking !== null &&
      el('details', { class: 'chat-thinking', attrs: { open: thinkingOpen } }, [
        el('summary', { text: parsed.isThinking && streaming ? 'Thinking…' : 'Thinking' }),
        el('p', { class: 'chat-text', text: parsed.thinking }),
      ]),
    parsed.answer ? markdown(parsed.answer) : streaming && el('p', { class: 'chat-text muted', text: '…' }),
    !streaming &&
      el('div', { class: 'chat-actions' }, [
        message.stopped && el('span', { class: 'chat-note', text: 'Stopped' }),
        parsed.answer && button({ label: 'Copy reply', icon: 'copy', iconOnly: true, variant: 'ghost', onClick: () => void copyToClipboard(parsed.answer) }),
      ]),
  ]);
}
