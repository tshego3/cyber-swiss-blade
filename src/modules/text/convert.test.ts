import { describe, expect, it } from 'vitest';
import { countText, joinLines } from './convert';

describe('joinLines', () => {
  it('joins Windows, Unix, and old Mac line breaks with a space', () => {
    expect(joinLines('one\r\ntwo\nthree\rfour')).toEqual({ text: 'one two three four', lines: 4 });
  });

  it('uses the selected separator', () => {
    expect(joinLines('a\nb', 'none').text).toBe('ab');
    expect(joinLines('a\nb', 'comma').text).toBe('a, b');
  });

  it('drops blank lines and a final line break', () => {
    expect(joinLines('a\nb\n', 'comma')).toEqual({ text: 'a, b', lines: 2 });
    expect(joinLines('a\n\n  \nb', 'comma')).toEqual({ text: 'a, b', lines: 2 });
    expect(joinLines('')).toEqual({ text: '', lines: 0 });
  });
});

describe('countText', () => {
  it('counts every character, including spaces, tabs, and line breaks', () => {
    expect(countText('Hi there\n\tyou')).toEqual({ characters: 13, charactersWithoutWhitespace: 10, whitespace: 3, words: 3, lines: 2, utf8Bytes: 13, utf16Length: 13 });
  });

  it('counts an emoji with a skin tone and a Windows line break as one character each', () => {
    const counts = countText('👍🏽\r\nok');
    expect(counts.characters).toBe(4);
    expect(counts.whitespace).toBe(1);
    expect(counts.utf16Length).toBe(8);
    expect(counts.utf8Bytes).toBe(12);
    expect(counts.lines).toBe(2);
  });

  it('returns zeros for empty text and counts a whitespace-only text', () => {
    expect(countText('')).toEqual({ characters: 0, charactersWithoutWhitespace: 0, whitespace: 0, words: 0, lines: 0, utf8Bytes: 0, utf16Length: 0 });
    expect(countText('   ')).toMatchObject({ characters: 3, whitespace: 3, words: 0, lines: 1 });
  });
});
