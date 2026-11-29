import { describe, expect, it } from 'vitest';
import { MAX_ENCODED_PROMPT, endpointProblem, extractReply, flattenTurns, modeFor, modelsUrl, parseModelList, parseRemoteEvent, promptUrl, remoteRequestBody } from './remote';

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

  it('reads model IDs without duplicates, free ones first', () => {
    expect(parseModelList({ data: [{ id: 'b' }, { id: 'a' }, { id: 'b' }, { name: 'no id' }, 'junk'] })).toEqual([
      { id: 'a', free: false },
      { id: 'b', free: false },
      { id: 'no id', free: false },
    ]);
    expect(parseModelList({ error: 'nope' })).toEqual([]);
  });

  it('marks free models from prices, providers, and the :free suffix', () => {
    const list = parseModelList({
      data: [
        { id: 'paid/model', pricing: { prompt: '0.000001', completion: '0.000002' } },
        { id: 'zero/model', pricing: { prompt: '0', completion: '0' } },
        { id: 'hf/model', providers: [{ is_free: false }, { is_free: true }] },
        { id: 'some/model:free' },
      ],
    });
    expect(list.map((option) => `${option.id}:${String(option.free)}`)).toEqual(['hf/model:true', 'some/model:free:true', 'zero/model:true', 'paid/model:false']);
  });

  it('keeps only the anonymous models of a keyless Pollinations-style list', () => {
    expect(parseModelList([{ name: 'openai-fast', tier: 'anonymous' }, { name: 'premium', tier: 'seed' }], true)).toEqual([{ id: 'openai-fast', free: true }]);
  });

  it('uses the prompt mode for addresses with {prompt}', () => {
    expect(modeFor('https://text.pollinations.ai/{prompt}?model={model}')).toBe('prompt-get');
    expect(modeFor('https://example.com/ask?q={prompt}')).toBe('prompt-get');
    expect(modeFor('https://openrouter.ai/api/v1/chat/completions')).toBe('openai');
    expect(modelsUrl('https://example.com/ask?q={prompt}')).toBeNull();
  });

  it('flattens a chat into one prompt and drops the oldest turns when it is too long', () => {
    expect(flattenTurns([{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hi' }])).toBe('Be brief.\n\nHi');
    expect(flattenTurns([{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }, { role: 'user', content: 'Again' }])).toBe('User: Hi\n\nAssistant: Hello\n\nUser: Again\n\nAssistant:');
    const long = flattenTurns([{ role: 'user', content: 'x'.repeat(3000) }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'latest' }]);
    expect(encodeURIComponent(long).length).toBeLessThanOrEqual(MAX_ENCODED_PROMPT);
    expect(long.endsWith('User: latest\n\nAssistant:')).toBe(true);
  });

  it('limits the encoded length, so CJK text and emoji fit in the address', () => {
    const cjk = flattenTurns([{ role: 'user', content: '漢'.repeat(2400) }, { role: 'assistant', content: 'ok' }, { role: 'user', content: '最新' }]);
    expect(encodeURIComponent(cjk).length).toBeLessThanOrEqual(MAX_ENCODED_PROMPT);
    expect(cjk.endsWith('User: 最新\n\nAssistant:')).toBe(true);
    const emoji = flattenTurns([{ role: 'user', content: '😀'.repeat(1000) }]);
    expect(encodeURIComponent(emoji).length).toBeLessThanOrEqual(MAX_ENCODED_PROMPT);
    expect(emoji.length).toBeGreaterThan(0);
  });

  it('puts the encoded prompt and model into the address', () => {
    expect(promptUrl('https://text.pollinations.ai/{prompt}?model={model}', 'a b?', 'openai-fast')).toBe('https://text.pollinations.ai/a%20b%3F?model=openai-fast');
  });

  it('reads replies from plain text and JSON, and rejects failures sent with HTTP 200', () => {
    expect(extractReply('Hey there', 'text/plain')).toBe('Hey there');
    expect(extractReply('{"status":true,"response":"Hello there, friend!"}', 'application/json')).toBe('Hello there, friend!');
    expect(extractReply('{"status":true,"data":{"response":"Nested"}}', 'application/json')).toBe('Nested');
    expect(extractReply('{"status":false,"response":"x"}', 'application/json')).toBeNull();
    expect(extractReply('{"data":{"response":"Invalid Request"}}', 'application/json')).toBeNull();
    expect(extractReply('   ', 'text/plain')).toBeNull();
    expect(extractReply('{"name":"x","error":false}', 'text/plain')).toBe('{"name":"x","error":false}');
    expect(extractReply('{"response":"Fine","error":null}', 'application/json')).toBe('Fine');
    expect(extractReply('{"error":"quota"}', 'application/json')).toBeNull();
    expect(extractReply('{"status":true,"message":"success","result":"The answer"}', 'application/json')).toBe('The answer');
  });

  it('reads a whole answer from a server that does not stream', () => {
    expect(parseRemoteEvent('{"choices":[{"message":{"content":"Full"},"finish_reason":"stop"}]}')).toEqual({ content: 'Full', reasoning: '', done: true, failed: false });
  });
});
