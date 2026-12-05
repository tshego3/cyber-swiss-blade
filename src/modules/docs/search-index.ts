import { onceAsync } from '../../core/once';
import { ARTICLES, loadArticleBody } from './catalog';
import { buildSearchDocument, type SearchDocument } from './search';

export interface SearchIndex {
  readonly documents: readonly SearchDocument[];
  readonly complete: boolean;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Each article is loaded and indexed once, from the chunk the app already caches. Each parse runs in its
// own task, so the page stays responsive. A failed article is not kept, so the next call tries it again.
// Some browsers keep a failed dynamic import of the chunk; there, the article loads again only after a reload.
// The service worker caches every article chunk at install, so a failure is rare.
const LOADERS = ARTICLES.map((entry) =>
  onceAsync(async () => {
    const body = await loadArticleBody(entry.slug);
    await nextTask();
    return buildSearchDocument(entry, body);
  }),
);

// An article that failed to load is still searched by its title, summary, category, and headings.
export async function loadSearchIndex(): Promise<SearchIndex> {
  const results = await Promise.allSettled(LOADERS.map((load) => load()));
  let complete = true;
  const documents = ARTICLES.map((entry, index): SearchDocument => {
    const result = results[index];
    if (result?.status === 'fulfilled') return result.value;
    complete = false;
    console.error(`Docs search could not index ${entry.slug}`, result?.reason);
    return { entry, sections: [] };
  });
  return { documents, complete };
}
