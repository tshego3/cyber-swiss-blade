import { describe, expect, it } from 'vitest';
import { isRepoId, parseModelFiles, parseSearch, toCatalogModel } from './huggingface';

describe('Hugging Face search', () => {
  it('keeps valid repositories and reads downloads and gating', () => {
    const repos = parseSearch([
      { id: 'org/model-GGUF', downloads: 10, likes: 2, gated: false },
      { id: 'org/gated', gated: 'manual' },
      { id: 'not a repo' },
      'junk',
    ]);
    expect(repos).toEqual([
      { id: 'org/model-GGUF', downloads: 10, likes: 2, gated: false },
      { id: 'org/gated', downloads: 0, likes: 0, gated: true },
    ]);
    expect(() => parseSearch({})).toThrow();
  });

  it('accepts only owner/name repository IDs', () => {
    expect(isRepoId('ggml-org/SmolVLM-256M-Instruct-GGUF')).toBe(true);
    expect(isRepoId('../etc')).toBe(false);
    expect(isRepoId('a/b/c')).toBe(false);
  });

  it('lists GGUF models smallest first, joins shards, and separates projectors', () => {
    const detail = parseModelFiles('org/m', {
      cardData: { license: 'apache-2.0' },
      siblings: [
        { rfilename: 'README.md', size: 1 },
        { rfilename: 'm-Q8_0.gguf', size: 300 },
        { rfilename: 'm-F16-00002-of-00002.gguf', size: 500 },
        { rfilename: 'm-F16-00001-of-00002.gguf', size: 500 },
        { rfilename: 'mmproj-m-f16.gguf', size: 90 },
        { rfilename: 'mmproj-m-Q8_0.gguf', size: 50 },
      ],
    });
    expect(detail.models).toEqual([
      { name: 'm-Q8_0', files: ['m-Q8_0.gguf'], bytes: 300 },
      { name: 'm-F16', files: ['m-F16-00001-of-00002.gguf', 'm-F16-00002-of-00002.gguf'], bytes: 1000 },
    ]);
    expect(detail.projectors.map((file) => file.name)).toEqual(['mmproj-m-Q8_0.gguf', 'mmproj-m-f16.gguf']);
    expect(detail.licence).toBe('apache-2.0');
    expect(detail.licenceUrl).toBe('https://huggingface.co/org/m');
  });

  it('turns a choice into a catalog model with the projector last', () => {
    const detail = parseModelFiles('org/m', { siblings: [{ rfilename: 'm-Q4_K_M.gguf', size: 400 }, { rfilename: 'mmproj-m.gguf', size: 100 }] });
    const [option] = detail.models;
    const [projector] = detail.projectors;
    const model = option && toCatalogModel(detail, option, projector ?? null);
    expect(model).toMatchObject({ id: 'hf:org/m/m-Q4_K_M', files: ['m-Q4_K_M.gguf', 'mmproj-m.gguf'], bytes: 500, quant: 'Q4_K_M', contextLength: 0 });
  });
});
