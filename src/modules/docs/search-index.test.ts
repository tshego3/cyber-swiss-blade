import { describe, expect, it, vi } from 'vitest';
import { buildEntry } from './entry';

const ENTRIES = ['alpha', 'beta'].map((slug) => buildEntry(slug, `---\ntitle: ${slug}\nsummary: About ${slug}\ncategory: Reference\norder: 1\n---\n# ${slug}\n`));
const failures = new Set<string>(['beta']);

vi.mock('./catalog', () => ({
  ARTICLES: ENTRIES,
  loadArticleBody: (slug: string): Promise<string> => (failures.has(slug) ? Promise.reject({ type: 'network', message: 'offline' }) : Promise.resolve(`# ${slug}\n\nBody of ${slug}.\n`)),
}));

describe('docs search index', () => {
  it('keeps the articles that loaded and retries only the ones that failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { loadSearchIndex } = await import('./search-index');
    const first = await loadSearchIndex();
    expect(first.complete).toBe(false);
    expect(first.documents.map((document) => [document.entry.slug, document.sections.length])).toEqual([['alpha', 1], ['beta', 0]]);

    failures.clear();
    const second = await loadSearchIndex();
    expect(second.complete).toBe(true);
    expect(second.documents.map((document) => document.sections.length)).toEqual([1, 1]);
  });
});
