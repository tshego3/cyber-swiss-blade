import { describe, expect, it } from 'vitest';
import { CHAT_CATALOG, contextSize, fileSlug, ggufHeaderProblem, modelUrls, normaliseSettings, parseThinking, promptTurns, resolveGpuLayers, transcriptMarkdown } from './chat-data';

function header(magic: string, version: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([...magic].map((char) => char.charCodeAt(0)));
  new DataView(bytes.buffer).setUint32(4, version, true);
  return bytes;
}

describe('chat helpers', () => {
  it('builds Hugging Face resolve URLs for every file of a catalog model', () => {
    const [model] = CHAT_CATALOG;
    expect(model && modelUrls(model)).toEqual(['https://huggingface.co/lmstudio-community/gemma-3-270m-it-GGUF/resolve/main/gemma-3-270m-it-Q8_0.gguf']);
  });

  it('offloads to the GPU only when the model fits in one buffer', () => {
    expect(resolveGpuLayers(500, 1000, 2000)).toBe(999);
    expect(resolveGpuLayers(950, 1000, 2000)).toBe(0);
  });

  it('caps the context at 4096 tokens', () => {
    expect(contextSize(32_768)).toBe(4096);
    expect(contextSize(2048)).toBe(2048);
  });

  it('clamps generation settings and falls back on invalid numbers', () => {
    expect(normaliseSettings({ systemPrompt: '  Be brief. ', temperature: 5, maxTokens: 2 })).toEqual({ systemPrompt: 'Be brief.', temperature: 2, maxTokens: 16 });
    expect(normaliseSettings({ systemPrompt: '', temperature: Number.NaN, maxTokens: Number.NaN })).toEqual({ systemPrompt: '', temperature: 0.7, maxTokens: 1024 });
  });

  it('puts the system prompt first and drops an empty one', () => {
    const history = [{ role: 'user', content: 'Hi' }] as const;
    expect(promptTurns({ systemPrompt: 'Be brief.', temperature: 1, maxTokens: 64 }, history)).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hi' },
    ]);
    expect(promptTurns({ systemPrompt: '', temperature: 1, maxTokens: 64 }, history)).toEqual([{ role: 'user', content: 'Hi' }]);
  });

  it('sends earlier replies without reasoning and drops replies with no answer', () => {
    const history = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: '<think>greet</think>Hello' },
      { role: 'user', content: 'Again' },
      { role: 'assistant', content: '<think>stopped early' },
    ] as const;
    expect(promptTurns({ systemPrompt: '', temperature: 1, maxTokens: 64 }, history)).toEqual([
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello' },
      { role: 'user', content: 'Again' },
    ]);
  });

  it('merges turns from one role so roles alternate after a reply with no answer', () => {
    const history = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: '<think>stopped early' },
      { role: 'user', content: 'Again' },
    ] as const;
    expect(promptTurns({ systemPrompt: '', temperature: 1, maxTokens: 64 }, history)).toEqual([{ role: 'user', content: 'Hi\n\nAgain' }]);
  });

  it('makes a safe file name from a model name with dots', () => {
    expect(fileSlug('Qwen3 0.6B (Q4_K_M)')).toBe('qwen3-0-6b-q4-k-m');
    expect(fileSlug('Llama 3.2 1B Instruct')).toBe('llama-3-2-1b-instruct');
    expect(fileSlug('...')).toBe('model');
  });

  it('splits a finished think block from the answer', () => {
    expect(parseThinking('<think> plan </think> Answer')).toEqual({ thinking: 'plan', answer: 'Answer', isThinking: false });
  });

  it('reports an open think block while it still streams', () => {
    expect(parseThinking('<think>still going')).toEqual({ thinking: 'still going', answer: '', isThinking: true });
    expect(parseThinking('Plain answer')).toEqual({ thinking: null, answer: 'Plain answer', isThinking: false });
  });

  it('accepts GGUF versions 1 to 3 and rejects other files', () => {
    expect(ggufHeaderProblem(header('GGUF', 3), 1000)).toBeNull();
    expect(ggufHeaderProblem(header('GGUF', 9), 1000)).toBe('This GGUF version (9) is not supported.');
    expect(ggufHeaderProblem(header('PK\u0003\u0004', 3), 1000)).toBe('This is not a GGUF file.');
    expect(ggufHeaderProblem(new Uint8Array(4), 4)).toBe('The file is too small to be a GGUF model.');
    expect(ggufHeaderProblem(new Uint8Array(0), 0)).toBe('The file is empty.');
  });

  it('writes a Markdown transcript without the reasoning trace', () => {
    const markdown = transcriptMarkdown('Qwen3', [
      { role: 'system', content: 'hidden' },
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: '<think>x</think>Hello' },
    ]);
    expect(markdown).toBe('# Chat with Qwen3\n\n## You\n\nHi\n\n## Assistant\n\nHello\n');
  });
});
