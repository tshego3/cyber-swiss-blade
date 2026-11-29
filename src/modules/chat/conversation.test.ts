import { describe, expect, it } from 'vitest';
import { MAX_STORED_CHARS, appendUserTurn, conversationTitle, fileSlug, historyTurns, normaliseSettings, parseThinking, promptTurns, storedText, transcriptMarkdown, withDocuments } from './conversation';

const NO_SYSTEM = { systemPrompt: '', temperature: 1, maxTokens: 64 };

describe('chat conversation helpers', () => {
  it('clamps generation settings and falls back on invalid numbers', () => {
    expect(normaliseSettings({ systemPrompt: '  Be brief. ', temperature: 5, maxTokens: 2 })).toEqual({ systemPrompt: 'Be brief.', temperature: 2, maxTokens: 16 });
    expect(normaliseSettings({ systemPrompt: '', temperature: Number.NaN, maxTokens: Number.NaN })).toEqual({ systemPrompt: '', temperature: 0.7, maxTokens: 1024 });
  });

  it('puts the system prompt first and drops an empty one', () => {
    const history = [{ role: 'user', content: 'Hi' }] as const;
    expect(promptTurns({ ...NO_SYSTEM, systemPrompt: 'Be brief.' }, history)).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hi' },
    ]);
    expect(promptTurns(NO_SYSTEM, history)).toEqual([{ role: 'user', content: 'Hi' }]);
  });

  it('sends earlier replies without reasoning and merges turns so roles alternate', () => {
    const history = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: '<think>greet</think>Hello' },
      { role: 'user', content: 'Again' },
      { role: 'assistant', content: '<think>stopped early' },
      { role: 'user', content: 'Still there?' },
    ] as const;
    expect(promptTurns(NO_SYSTEM, history)).toEqual([
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello' },
      { role: 'user', content: 'Again\n\nStill there?' },
    ]);
  });

  it('splits a finished think block from the answer and reports an open one', () => {
    expect(parseThinking('<think> plan </think> Answer')).toEqual({ thinking: 'plan', answer: 'Answer', isThinking: false });
    expect(parseThinking('<think>still going')).toEqual({ thinking: 'still going', answer: '', isThinking: true });
    expect(parseThinking('Plain answer')).toEqual({ thinking: null, answer: 'Plain answer', isThinking: false });
  });

  it('puts document text in front of the message and keeps quotes out of the file name', () => {
    expect(withDocuments('Summarise', [{ name: 'a "b".txt', text: 'Body' }])).toBe("<file name=\"a 'b'.txt\">\nBody\n</file>\n\nSummarise");
    expect(withDocuments('Hi', [])).toBe('Hi');
  });

  it('makes a one-line title of at most 60 characters', () => {
    expect(conversationTitle('  What is\nthe weather?  ')).toBe('What is the weather?');
    expect(conversationTitle('x'.repeat(80))).toHaveLength(60);
    expect(conversationTitle('   ')).toBe('New chat');
  });

  it('orders stored messages by sequence', () => {
    const base = { conversationId: 'c', attachments: [], stopped: false };
    expect(historyTurns([{ ...base, seq: 2, role: 'assistant', content: 'B' }, { ...base, seq: 1, role: 'user', content: 'A' }])).toEqual([
      { role: 'user', content: 'A' },
      { role: 'assistant', content: 'B' },
    ]);
  });

  it('adds the new message with its images, even when it has no text', () => {
    expect(appendUserTurn([{ role: 'system', content: 'Be brief.' }], '', ['img'])).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: '', images: ['img'] },
    ]);
  });

  it('joins an unanswered earlier message so roles still alternate', () => {
    expect(appendUserTurn([{ role: 'user', content: 'Hi' }], 'Again', [])).toEqual([{ role: 'user', content: 'Hi\n\nAgain' }]);
  });

  it('sends documents from this session with their message', () => {
    const base = { conversationId: 'c', attachments: [], stopped: false };
    const documents = new Map([['m1', [{ name: 'a.txt', text: 'Body' }]]]);
    expect(historyTurns([{ ...base, id: 'm1', seq: 1, role: 'user', content: 'Summarise' }, { ...base, id: 'm2', seq: 2, role: 'assistant', content: 'Done' }], documents)).toEqual([
      { role: 'user', content: '<file name="a.txt">\nBody\n</file>\n\nSummarise' },
      { role: 'assistant', content: 'Done' },
    ]);
  });

  it('caps stored text and says it was cut', () => {
    expect(storedText('short')).toBe('short');
    const long = storedText('x'.repeat(MAX_STORED_CHARS + 50));
    expect(long).toHaveLength(MAX_STORED_CHARS);
    expect(long.endsWith('[Truncated in the saved chat.]')).toBe(true);
  });

  it('makes a safe file name and a Markdown transcript without reasoning', () => {
    expect(fileSlug('Qwen3 0.6B (Q4_K_M)')).toBe('qwen3-0-6b-q4-k-m');
    expect(fileSlug('...')).toBe('chat');
    expect(transcriptMarkdown('Trip plan', [{ role: 'system', content: 'hidden' }, { role: 'user', content: 'Hi' }, { role: 'assistant', content: '<think>x</think>Hello' }])).toBe(
      '# Trip plan\n\n## You\n\nHi\n\n## Assistant\n\nHello\n',
    );
  });
});
