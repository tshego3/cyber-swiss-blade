import { describe, expect, it } from 'vitest';
import { CHAT_CATALOG, cachedEntries, contextSize, ggufHeaderProblem, isVisionModel, modelUrls, resolveGpuLayers } from './catalog';

function header(magic: string, version: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([...magic].map((char) => char.charCodeAt(0)));
  new DataView(bytes.buffer).setUint32(4, version, true);
  return bytes;
}

const HF = 'https://huggingface.co';

describe('chat catalog', () => {
  it('builds Hugging Face resolve URLs for every file, projector included', () => {
    const vision = CHAT_CATALOG.find((model) => model.id === 'smolvlm-256m-instruct-q8');
    expect(vision && modelUrls(vision)).toEqual([
      `${HF}/ggml-org/SmolVLM-256M-Instruct-GGUF/resolve/main/SmolVLM-256M-Instruct-Q8_0.gguf`,
      `${HF}/ggml-org/SmolVLM-256M-Instruct-GGUF/resolve/main/mmproj-SmolVLM-256M-Instruct-Q8_0.gguf`,
    ]);
    expect(vision && isVisionModel(vision)).toBe(true);
  });

  it('offloads to the GPU only when the model fits in one buffer', () => {
    expect(resolveGpuLayers(500, 1000, 2000)).toBe(999);
    expect(resolveGpuLayers(950, 1000, 2000)).toBe(0);
  });

  it('caps the context at 4096 tokens and uses 4096 when the length is unknown', () => {
    expect(contextSize(32_768)).toBe(4096);
    expect(contextSize(2048)).toBe(2048);
    expect(contextSize(0)).toBe(4096);
  });

  it('accepts GGUF versions 1 to 3 and rejects other files', () => {
    expect(ggufHeaderProblem(header('GGUF', 3), 1000)).toBeNull();
    expect(ggufHeaderProblem(header('GGUF', 9), 1000)).toBe('This GGUF version (9) is not supported.');
    expect(ggufHeaderProblem(header('PK\u0003\u0004', 3), 1000)).toBe('This is not a GGUF file.');
    expect(ggufHeaderProblem(new Uint8Array(4), 4)).toBe('The file is too small to be a GGUF model.');
    expect(ggufHeaderProblem(new Uint8Array(0), 0)).toBe('The file is empty.');
  });

  it('groups downloaded files outside the catalog into models, with shards and projectors joined', () => {
    const [first] = CHAT_CATALOG;
    const catalogUrl = first ? modelUrls(first)[0] ?? '' : '';
    const entries = cachedEntries(
      [
        { url: catalogUrl, bytes: 1 },
        { url: `${HF}/a/big/resolve/main/big-00002-of-00002.gguf`, bytes: 20 },
        { url: `${HF}/a/big/resolve/main/big-00001-of-00002.gguf`, bytes: 10 },
        { url: `${HF}/a/vis/resolve/main/vis-Q4_K_M.gguf`, bytes: 5 },
        { url: `${HF}/a/vis/resolve/main/mmproj-vis-f16.gguf`, bytes: 2 },
      ],
      CHAT_CATALOG,
    );
    expect(entries).toEqual([
      { name: 'big', urls: [`${HF}/a/big/resolve/main/big-00001-of-00002.gguf`, `${HF}/a/big/resolve/main/big-00002-of-00002.gguf`], bytes: 30 },
      { name: 'vis-Q4_K_M', urls: [`${HF}/a/vis/resolve/main/vis-Q4_K_M.gguf`, `${HF}/a/vis/resolve/main/mmproj-vis-f16.gguf`], bytes: 7 },
    ]);
  });
});
