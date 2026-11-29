export type Separator = 'space' | 'none' | 'comma';

const SEPARATORS: Readonly<Record<Separator, string>> = { space: ' ', none: '', comma: ', ' };
const LINE_BREAK = /\r\n|\n|\r/;

export interface JoinResult {
  readonly text: string;
  readonly lines: number;
}

// Blank lines (also the one after a final line break) are dropped, so no separator is doubled or left at the end.
export function joinLines(text: string, separator: Separator = 'space'): JoinResult {
  const lines = text.split(LINE_BREAK).filter((line) => line.trim() !== '');
  return { text: lines.join(SEPARATORS[separator]), lines: lines.length };
}

export interface TextCounts {
  readonly characters: number;
  readonly charactersWithoutWhitespace: number;
  readonly whitespace: number;
  readonly words: number;
  readonly lines: number;
  readonly utf8Bytes: number;
  readonly utf16Length: number;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const WHITESPACE = /^\s+$/;

// Characters are what a reader sees: an emoji with a skin tone is 1, and so is a Windows line break (\r\n).
export function countText(text: string): TextCounts {
  let characters = 0;
  let whitespace = 0;
  for (const { segment } of graphemes.segment(text)) {
    characters += 1;
    if (WHITESPACE.test(segment)) whitespace += 1;
  }
  let wordCount = 0;
  for (const segment of words.segment(text)) if (segment.isWordLike) wordCount += 1;
  return {
    characters,
    charactersWithoutWhitespace: characters - whitespace,
    whitespace,
    words: wordCount,
    lines: text === '' ? 0 : text.split(LINE_BREAK).length,
    utf8Bytes: new TextEncoder().encode(text).length,
    utf16Length: text.length,
  };
}
