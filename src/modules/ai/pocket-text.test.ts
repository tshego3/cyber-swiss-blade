import { describe, expect, it } from 'vitest';
import { parseBundle, parseNpy, prepareText, splitText } from './pocket-text';

const ENTRY = { dtype: 'float32', fill: 'nan', input_name: 'state_0', output_name: 'out_state_0', shape: [2, 1, 1000, 16, 64] };

function npy(header: string, values: readonly number[]): Uint8Array {
  const text = new TextEncoder().encode(header);
  const bytes = new Uint8Array(10 + text.length + values.length * 4);
  bytes.set([0x93, ...new TextEncoder().encode('NUMPY'), 1, 0], 0);
  const view = new DataView(bytes.buffer);
  view.setUint16(8, text.length, true);
  bytes.set(text, 10);
  values.forEach((value, index) => view.setFloat32(10 + text.length + index * 4, value, true));
  return bytes;
}

describe('Pocket TTS bundle and text', () => {
  it('reads the bundle and its state manifests', () => {
    const bundle = parseBundle({ sample_rate: 24000, latent_dim: 32, conditioning_dim: 1024, insert_bos_before_voice: true, flow_lm_state_manifest: [ENTRY], mimi_state_manifest: [{ ...ENTRY, dtype: 'bool', fill: 'ones', shape: [1] }] });
    expect(bundle).toEqual({
      latentDim: 32,
      conditioningDim: 1024,
      insertBos: true,
      flowState: [{ inputName: 'state_0', outputName: 'out_state_0', dtype: 'float32', shape: [2, 1, 1000, 16, 64], fill: 'nan' }],
      mimiState: [{ inputName: 'state_0', outputName: 'out_state_0', dtype: 'bool', shape: [1], fill: 'ones' }],
    });
  });

  it('rejects a bundle with another sample rate or a bad manifest', () => {
    const base = { sample_rate: 24000, latent_dim: 32, conditioning_dim: 1024, flow_lm_state_manifest: [ENTRY], mimi_state_manifest: [] };
    expect(parseBundle({ ...base, sample_rate: 16000 })).toBeNull();
    expect(parseBundle({ ...base, flow_lm_state_manifest: [{ ...ENTRY, dtype: 'float16' }] })).toBeNull();
    expect(parseBundle({ ...base, flow_lm_state_manifest: [{ ...ENTRY, shape: [-1] }] })).toBeNull();
    expect(parseBundle(null)).toBeNull();
  });

  it('reads a float32 .npy file', () => {
    expect(parseNpy(npy("{'descr': '<f4', 'fortran_order': False, 'shape': (1, 1, 2), }", [0.5, -1]))).toEqual({ data: new Float32Array([0.5, -1]), shape: [1, 1, 2] });
    expect(parseNpy(npy("{'descr': '<f8', 'fortran_order': False, 'shape': (1,), }", [0, 0]))).toBeNull();
    expect(parseNpy(npy("{'descr': '<f4', 'fortran_order': False, 'shape': (4,), }", [1]))).toBeNull();
    expect(parseNpy(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('cleans the text: one space, a capital first letter, and an end mark', () => {
    expect(prepareText('  hello\n  world ')).toBe('Hello world.');
    expect(prepareText('Is it ready?')).toBe('Is it ready?');
    expect(prepareText('   ')).toBe('');
  });

  it('splits long text into sentences and word groups of at most 50 tokens', () => {
    const words = (part: string): number => part.split(' ').length;
    expect(splitText('One two. Three four!', words)).toEqual(['One two.', 'Three four!']);
    expect(splitText('Version 1.5 is out. See example.com now', words)).toEqual(['Version 1.5 is out.', 'See example.com now']);
    const long = Array.from({ length: 120 }, (_, index) => `w${index}`).join(' ');
    const chunks = splitText(long, words);
    expect(chunks.map(words)).toEqual([50, 50, 20]);
    expect(chunks.join(' ')).toBe(long);
  });
});
