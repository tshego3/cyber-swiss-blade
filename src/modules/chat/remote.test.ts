import { describe, expect, it } from 'vitest';
import { endpointProblem, modelsUrl, parseModelList, parseRemoteEvent, remoteRequestBody } from './remote';

describe('online API helpers', () => {
  it('allows https anywhere and http only on this device', () => {
    expect(endpointProblem('https://openrouter.ai/api/v1/chat/completions')).toBeNull();
    expect(endpointProblem('http://localhost:11434/v1/chat/completions')).toBeNull();
    expect(endpointProblem('http://example.com/v1')).not.toBeNull();
    expect(endpointProblem('not a url')).not.toBeNull();
  });

  it('builds a streaming request and sends images as data URLs', () => {
    const body: unknown = JSON.parse(
      remoteRequestBody('gpt-4o-mini', [{ role: 'user', content: 'What is this?', images: [{ bytes: new Uint8Array([1, 2, 3]).buffer, type: 'image/png' }] }], 0.5, 256),
    );
    expect(body).toEqual({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'What is this?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } }] }],
      stream: true,
      temperature: 0.5,
      max_tokens: 256,
    });
  });

  it('reads streamed content, reasoning, the end marker, and errors', () => {
    expect(parseRemoteEvent('{"choices":[{"delta":{"content":"Hi"}}]}')).toEqual({ content: 'Hi', reasoning: '', done: false, failed: false });
    expect(parseRemoteEvent('{"choices":[{"delta":{"reasoning":"hmm"}}]}').reasoning).toBe('hmm');
    expect(parseRemoteEvent('{"choices":[{"delta":{"reasoning_content":"plan"}}]}').reasoning).toBe('plan');
    expect(parseRemoteEvent('[DONE]').done).toBe(true);
    expect(parseRemoteEvent('{"error":{"message":"bad key"}}').failed).toBe(true);
    expect(parseRemoteEvent('not json')).toEqual({ content: '', reasoning: '', done: false, failed: false });
  });

  it('finds the model list next to the chat endpoint', () => {
    expect(modelsUrl('https://openrouter.ai/api/v1/chat/completions')).toBe('https://openrouter.ai/api/v1/models');
    expect(modelsUrl('http://localhost:11434/v1/chat/completions/')).toBe('http://localhost:11434/v1/models');
    expect(modelsUrl('https://text.example/openai')).toBeNull();
  });

  it('reads model IDs sorted and without duplicates', () => {
    expect(parseModelList({ data: [{ id: 'b' }, { id: 'a' }, { id: 'b' }, { name: 'no id' }, 'junk'] })).toEqual(['a', 'b']);
    expect(parseModelList({ error: 'nope' })).toEqual([]);
  });

  it('reads a whole answer from a server that does not stream', () => {
    expect(parseRemoteEvent('{"choices":[{"message":{"content":"Full"},"finish_reason":"stop"}]}')).toEqual({ content: 'Full', reasoning: '', done: true, failed: false });
  });
});
