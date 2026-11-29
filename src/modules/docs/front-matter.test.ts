import { describe, expect, it } from 'vitest';
import { parseFrontMatter } from './front-matter';

describe('front matter', () => {
  it('reads keys and returns the body', () => {
    const result = parseFrontMatter('---\ntitle: A: B\norder: 20\n---\n# A: B\n\nText');
    expect(result.meta).toEqual({ title: 'A: B', order: '20' });
    expect(result.body).toBe('# A: B\n\nText');
  });

  it('returns the full text when there is no front matter', () => {
    expect(parseFrontMatter('# Title').body).toBe('# Title');
  });
});
