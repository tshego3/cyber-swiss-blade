import { describe, expect, it } from 'vitest';
import { createTokenizer, normalize, parseModel } from './sentencepiece';

// A tiny protobuf writer for test models.
function varint(value: number): number[] {
  const bytes: number[] = [];
  let rest = value;
  while (rest >= 0x80) {
    bytes.push((rest % 128) | 0x80);
    rest = Math.floor(rest / 128);
  }
  bytes.push(rest);
  return bytes;
}
const tag = (number: number, wire: number): number[] => varint(number * 8 + wire);
const bytesField = (number: number, data: readonly number[]): number[] => [...tag(number, 2), ...varint(data.length), ...data];
const intField = (number: number, value: number): number[] => [...tag(number, 0), ...varint(value)];
const floatField = (number: number, value: number): number[] => {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value, true);
  return [...tag(number, 5), ...new Uint8Array(view.buffer)];
};
const text = (value: string): number[] => [...new TextEncoder().encode(value)];

type TestPiece = readonly [string, number, number?];

function model(pieces: readonly TestPiece[], options: { readonly bpe?: boolean; readonly byteFallback?: boolean } = {}): Uint8Array {
  const out: number[] = [];
  for (const [piece, score, type] of pieces) out.push(...bytesField(1, [...bytesField(1, text(piece)), ...floatField(2, score), ...(type ? intField(3, type) : [])]));
  out.push(...bytesField(2, [...intField(3, options.bpe ? 2 : 1), ...intField(35, options.byteFallback ? 1 : 0)]));
  out.push(...bytesField(3, [...bytesField(1, text('identity')), ...intField(3, 1), ...intField(4, 1), ...intField(5, 1)]));
  return new Uint8Array(out);
}

const BASE: readonly TestPiece[] = [
  ['<unk>', 0, 2],
  ['<s>', 0, 3],
  ['▁', -3],
  ['▁hello', -1],
  ['▁he', -2],
  ['llo', -2],
  ['▁world', -1.5],
  ['h', -5],
  ['e', -5],
  ['l', -5],
  ['o', -5],
  ['w', -5],
  ['r', -5],
  ['d', -5],
];

describe('SentencePiece tokenizer', () => {
  it('reads the pieces, model type, and normalizer options', () => {
    const parsed = parseModel(model(BASE, { bpe: true, byteFallback: true }));
    expect(parsed.pieces).toHaveLength(BASE.length);
    expect(parsed.pieces[3]).toEqual({ piece: '▁hello', score: -1, type: 'normal' });
    expect(parsed.pieces[0]?.type).toBe('unknown');
    expect(parsed).toMatchObject({ modelType: 'bpe', byteFallback: true, unkId: 0, addDummyPrefix: true, removeExtraWhitespaces: true, nfkc: false });
  });

  it('adds the dummy prefix, collapses spaces, and escapes them', () => {
    expect(normalize('  hello   world ', parseModel(model(BASE)))).toBe('▁hello▁world');
  });

  it('picks the unigram segmentation with the best score', () => {
    const tokenizer = createTokenizer(parseModel(model(BASE)));
    expect(tokenizer.encode('hello world')).toEqual([3, 6]);
    expect(tokenizer.encode('')).toEqual([]);
  });

  it('gives unknown characters the unknown piece, or bytes with byte fallback', () => {
    expect(createTokenizer(parseModel(model(BASE))).encode('hello é')).toEqual([3, 2, 0]);
    const bytes: TestPiece[] = Array.from({ length: 256 }, (_, byte) => [`<0x${byte.toString(16).toUpperCase().padStart(2, '0')}>`, 0, 6]);
    const withBytes = createTokenizer(parseModel(model([...BASE, ...bytes], { byteFallback: true })));
    expect(withBytes.encode('hello é')).toEqual([3, 2, BASE.length + 0xc3, BASE.length + 0xa9]);
  });

  it('merges the best pairs first with BPE', () => {
    const pieces: TestPiece[] = [['<unk>', 0, 2], ['▁', -1], ['a', -1], ['b', -1], ['ab', -0.5], ['▁ab', -0.1], ['▁a', -0.9]];
    expect(createTokenizer(parseModel(model(pieces, { bpe: true }))).encode('ab')).toEqual([5]);
  });

  it('rejects a file that is not a tokenizer model', () => {
    expect(() => parseModel(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
    expect(() => parseModel(new Uint8Array())).toThrow();
  });
});
