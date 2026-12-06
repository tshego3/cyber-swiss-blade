// A SentencePiece tokenizer (encode only) that reads a tokenizer.model file (protobuf ModelProto).
// It supports the unigram and BPE model types, byte fallback, and the common normalizer options.
// Pocket TTS uses it to turn text into token IDs. Safe to use in workers: no DOM.

export interface Piece {
  readonly piece: string;
  readonly score: number;
  readonly type: PieceType;
}

export type PieceType = 'normal' | 'unknown' | 'control' | 'user' | 'unused' | 'byte';
export type ModelType = 'unigram' | 'bpe';

export interface SentencePieceModel {
  readonly pieces: readonly Piece[];
  readonly modelType: ModelType;
  readonly byteFallback: boolean;
  readonly unkId: number;
  readonly addDummyPrefix: boolean;
  readonly removeExtraWhitespaces: boolean;
  readonly escapeWhitespaces: boolean;
  readonly nfkc: boolean;
}

export interface SentencePieceError {
  readonly type: 'invalid-model';
  readonly message: string;
}

const PIECE_TYPES: Readonly<Record<number, PieceType>> = { 1: 'normal', 2: 'unknown', 3: 'control', 4: 'user', 5: 'unused', 6: 'byte' };
const WHITESPACE = '▁';
// SentencePiece gives an unknown character this much less than the lowest piece score.
const UNKNOWN_PENALTY = 10;
const MAX_FIELDS = 1_000_000;
const MAX_TEXT_CHARS = 10_000;

const INVALID: SentencePieceError = { type: 'invalid-model', message: 'The tokenizer file could not be read.' };

// Protobuf wire format: only what a ModelProto needs.
interface Field {
  readonly number: number;
  readonly varint: number;
  readonly bytes: Uint8Array | null;
  readonly fixed32: number;
}

function* fields(bytes: Uint8Array): Generator<Field> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const varint = (): number => {
    let result = 0;
    let scale = 1;
    for (let shift = 0; shift < 64; shift += 7) {
      const byte = bytes[offset];
      if (byte === undefined) throw INVALID;
      offset += 1;
      result += (byte & 0x7f) * scale;
      scale *= 128;
      if ((byte & 0x80) === 0) return result;
    }
    throw INVALID;
  };
  for (let count = 0; offset < bytes.length; count += 1) {
    if (count >= MAX_FIELDS) throw INVALID;
    const key = varint();
    const number = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 0) {
      yield { number, varint: varint(), bytes: null, fixed32: 0 };
    } else if (wire === 1) {
      offset += 8;
    } else if (wire === 2) {
      const length = varint();
      if (offset + length > bytes.length) throw INVALID;
      yield { number, varint: 0, bytes: bytes.subarray(offset, offset + length), fixed32: 0 };
      offset += length;
    } else if (wire === 5) {
      if (offset + 4 > bytes.length) throw INVALID;
      yield { number, varint: 0, bytes: null, fixed32: view.getFloat32(offset, true) };
      offset += 4;
    } else {
      throw INVALID;
    }
  }
  if (offset !== bytes.length) throw INVALID;
}

const decoder = new TextDecoder();

function parsePiece(bytes: Uint8Array): Piece {
  let piece = '';
  let score = 0;
  let type: PieceType = 'normal';
  for (const field of fields(bytes)) {
    if (field.number === 1 && field.bytes) piece = decoder.decode(field.bytes);
    else if (field.number === 2) score = field.fixed32;
    else if (field.number === 3) type = PIECE_TYPES[field.varint] ?? 'normal';
  }
  return { piece, score, type };
}

export function parseModel(bytes: Uint8Array): SentencePieceModel {
  const pieces: Piece[] = [];
  let modelType: ModelType = 'unigram';
  let byteFallback = false;
  let unkId = 0;
  let addDummyPrefix = true;
  let removeExtraWhitespaces = true;
  let escapeWhitespaces = true;
  let nfkc = false;
  for (const field of fields(bytes)) {
    if (!field.bytes) continue;
    if (field.number === 1) pieces.push(parsePiece(field.bytes));
    if (field.number === 2) {
      for (const trainer of fields(field.bytes)) {
        if (trainer.number === 3) modelType = trainer.varint === 2 ? 'bpe' : 'unigram';
        if (trainer.number === 35) byteFallback = trainer.varint !== 0;
        if (trainer.number === 40) unkId = trainer.varint;
      }
    }
    if (field.number === 3) {
      for (const normalizer of fields(field.bytes)) {
        if (normalizer.number === 1 && normalizer.bytes) nfkc = decoder.decode(normalizer.bytes).includes('nfkc');
        if (normalizer.number === 3) addDummyPrefix = normalizer.varint !== 0;
        if (normalizer.number === 4) removeExtraWhitespaces = normalizer.varint !== 0;
        if (normalizer.number === 5) escapeWhitespaces = normalizer.varint !== 0;
      }
    }
  }
  if (pieces.length === 0) throw INVALID;
  const unknown = pieces.findIndex((piece) => piece.type === 'unknown');
  return { pieces, modelType, byteFallback, unkId: unknown >= 0 ? unknown : unkId, addDummyPrefix, removeExtraWhitespaces, escapeWhitespaces, nfkc };
}

export function normalize(text: string, model: SentencePieceModel): string {
  let result = text.slice(0, MAX_TEXT_CHARS);
  if (model.nfkc) result = result.normalize('NFKC');
  if (model.removeExtraWhitespaces) result = result.replace(/\s+/g, ' ').trim();
  if (result === '') return '';
  if (model.addDummyPrefix) result = ` ${result}`;
  return model.escapeWhitespaces ? result.replace(/ /g, WHITESPACE) : result;
}

export interface Tokenizer {
  readonly encode: (text: string) => number[];
}

export function createTokenizer(model: SentencePieceModel): Tokenizer {
  const vocab = new Map<string, number>();
  const bytePieces = new Map<number, number>();
  let maxLength = 1;
  let minScore = 0;
  model.pieces.forEach((piece, id) => {
    if (piece.type === 'byte') {
      const match = /^<0x([0-9A-Fa-f]{2})>$/.exec(piece.piece);
      if (match?.[1]) bytePieces.set(Number.parseInt(match[1], 16), id);
      return;
    }
    if (piece.type !== 'normal' && piece.type !== 'user') return;
    if (!vocab.has(piece.piece)) vocab.set(piece.piece, id);
    maxLength = Math.max(maxLength, Array.from(piece.piece).length);
    minScore = Math.min(minScore, piece.score);
  });
  const encoder = new TextEncoder();

  // An unknown character: its UTF-8 bytes as byte pieces, or the unknown piece.
  const unknownIds = (char: string): number[] => {
    if (!model.byteFallback) return [model.unkId];
    const ids = Array.from(encoder.encode(char), (byte) => bytePieces.get(byte));
    return ids.every((id): id is number => id !== undefined) ? ids : [model.unkId];
  };
  const idsOf = (symbols: readonly string[]): number[] =>
    symbols.flatMap((symbol) => {
      const id = vocab.get(symbol);
      return id === undefined ? unknownIds(symbol) : [id];
    });

  // Unigram: the segmentation with the highest total score (Viterbi).
  const unigram = (chars: readonly string[]): number[] => {
    const best = new Float64Array(chars.length + 1).fill(-Infinity);
    const from = new Int32Array(chars.length + 1).fill(-1);
    best[0] = 0;
    for (let start = 0; start < chars.length; start += 1) {
      const base = best[start] ?? -Infinity;
      if (base === -Infinity) continue;
      let covered = false;
      let text = '';
      for (let end = start + 1; end <= Math.min(chars.length, start + maxLength); end += 1) {
        text += chars[end - 1] ?? '';
        const id = vocab.get(text);
        if (id === undefined) continue;
        covered ||= end === start + 1;
        const score = base + (model.pieces[id]?.score ?? 0);
        if (score > (best[end] ?? -Infinity)) {
          best[end] = score;
          from[end] = start;
        }
      }
      if (!covered) {
        const score = base + minScore - UNKNOWN_PENALTY;
        if (score > (best[start + 1] ?? -Infinity)) {
          best[start + 1] = score;
          from[start + 1] = start;
        }
      }
    }
    const symbols: string[] = [];
    for (let end = chars.length; end > 0; ) {
      const start = from[end] ?? end - 1;
      symbols.push(chars.slice(start, end).join(''));
      end = start;
    }
    return idsOf(symbols.reverse());
  };

  // BPE: merge the adjacent pair with the highest score until no pair is in the vocabulary.
  const bpe = (chars: readonly string[]): number[] => {
    const symbols = [...chars];
    for (let round = 0; round < chars.length; round += 1) {
      let bestIndex = -1;
      let bestScore = -Infinity;
      for (let index = 0; index + 1 < symbols.length; index += 1) {
        const id = vocab.get(`${symbols[index] ?? ''}${symbols[index + 1] ?? ''}`);
        const score = id === undefined ? -Infinity : (model.pieces[id]?.score ?? -Infinity);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
        }
      }
      if (bestIndex < 0) break;
      symbols.splice(bestIndex, 2, `${symbols[bestIndex] ?? ''}${symbols[bestIndex + 1] ?? ''}`);
    }
    return idsOf(symbols);
  };

  return {
    encode: (text) => {
      const chars = Array.from(normalize(text, model));
      if (chars.length === 0) return [];
      return model.modelType === 'bpe' ? bpe(chars) : unigram(chars);
    },
  };
}
