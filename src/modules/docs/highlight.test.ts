import { describe, expect, it } from 'vitest';
import { findRanges } from './highlight';

describe('docs search highlight', () => {
  it('finds every term, case ignored, in text order', () => {
    expect(findRanges('Copy the Certificate thumbprint. The certificate', ['certificate', 'thumbprint'])).toEqual([[9, 20], [21, 31], [37, 48]]);
  });

  it('merges terms that overlap', () => {
    expect(findRanges('async', ['asy', 'sync'])).toEqual([[0, 5]]);
  });

  it('finds nothing for no terms, or when lowercasing changes the length', () => {
    expect(findRanges('text', [])).toEqual([]);
    expect(findRanges('İstanbul', ['istanbul'])).toEqual([]);
  });
});
