import { describe, expect, it } from 'vitest';
import { classifyAttachment, frameSize, truncateText } from './attachments';
import { messagesOf, newestFirst, nextSeq, ownedBy, settingsId } from './data';
import type { Entity } from '../../core/repository';
import type { StoredMessage } from './types';

function message(id: string, conversationId: string, seq: number): Entity<StoredMessage> {
  return { id, updatedAt: '', conversationId, seq, role: 'user', content: id, attachments: [], stopped: false };
}

describe('chat data helpers', () => {
  it('sorts conversations with the newest change first', () => {
    expect(newestFirst([{ updatedAt: '2026-01-01' }, { updatedAt: '2026-03-01' }, { updatedAt: '2026-02-01' }]).map((item) => item.updatedAt)).toEqual(['2026-03-01', '2026-02-01', '2026-01-01']);
  });

  it('returns one conversation in sequence order and the next sequence number', () => {
    const all = [message('b', 'c1', 2), message('x', 'c2', 1), message('a', 'c1', 1)];
    expect(messagesOf(all, 'c1').map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(nextSeq(messagesOf(all, 'c1'))).toBe(3);
    expect(nextSeq([])).toBe(1);
  });

  it('keeps the user\'s own records and records not synced yet', () => {
    expect(ownedBy([{ id: 'a', ownerId: 'u1' }, { id: 'b', ownerId: 'u2' }, { id: 'c' }], 'u1').map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('keeps one settings record per user', () => {
    expect(settingsId('u1')).toBe('settings-u1');
  });
});

describe('chat attachments', () => {
  it('classifies files by type and extension', () => {
    expect(classifyAttachment('a.png', 'image/png')).toBe('image');
    expect(classifyAttachment('clip.mov', '')).toBe('video');
    expect(classifyAttachment('doc.pdf', '')).toBe('pdf');
    expect(classifyAttachment('notes.md', '')).toBe('text');
    expect(classifyAttachment('app.exe', 'application/octet-stream')).toBeNull();
  });

  it('truncates long text and scales video frames to 384 pixels on the long edge', () => {
    expect(truncateText('short')).toBe('short');
    expect(truncateText('x'.repeat(70_000))).toMatch(/\[Truncated: the file is longer than the model can read\.\]$/);
    expect(frameSize(1920, 1080)).toEqual({ width: 384, height: 216 });
    expect(frameSize(200, 100)).toEqual({ width: 200, height: 100 });
  });
});
