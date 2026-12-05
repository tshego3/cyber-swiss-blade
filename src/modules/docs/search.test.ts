import { describe, expect, it } from 'vitest';
import { buildEntry } from './entry';
import { buildSearchDocument, searchDocuments } from './search';

function document(slug: string, raw: string): ReturnType<typeof buildSearchDocument> {
  const entry = buildEntry(slug, raw);
  return buildSearchDocument(entry, raw.slice(raw.indexOf('\n---\n') + 5));
}

const DOCS = [
  document('alpha', '---\ntitle: Alpha guide\nsummary: First guide\ncategory: Reference\norder: 1\n---\n# Alpha guide\n\nIntro text.\n\n## Setup\n\nRun `npm install` to fetch packages.\n\n## Usage\n\n| Flag | Meaning |\n| --- | --- |\n| --verbose | Prints the Zebra log |\n'),
  document('beta', '---\ntitle: Beta notes\nsummary: Second guide\ncategory: Reference\norder: 2\n---\n# Beta notes\n\n- Install the Zebra driver.\n\n```sh\nzebra --start\n```\n'),
];

describe('docs full-text search', () => {
  it('splits articles into sections at level 2 and 3 headings', () => {
    expect(DOCS[0]?.sections.map((section) => section.heading?.id ?? null)).toEqual([null, 'setup', 'usage']);
  });

  it('finds words in paragraphs, code, tables, and lists', () => {
    expect(searchDocuments(DOCS, 'npm install').map((hit) => hit.entry.slug)).toEqual(['alpha']);
    expect(searchDocuments(DOCS, 'zebra').map((hit) => hit.entry.slug).sort()).toEqual(['alpha', 'beta']);
  });

  it('links a body hit to the nearest heading and marks the terms in the snippet', () => {
    const [hit] = searchDocuments(DOCS, 'zebra log');
    expect(hit?.heading?.id).toBe('usage');
    const marked = hit?.snippet?.marks.map(([from, to]) => hit.snippet?.text.slice(from, to));
    expect(marked).toEqual(['Zebra', 'log']);
  });

  it('needs every term and ranks title matches first', () => {
    expect(searchDocuments(DOCS, 'zebra missingword')).toEqual([]);
    const hits = searchDocuments([...DOCS, document('zebra', '---\ntitle: Zebra\nsummary: Third\ncategory: Reference\norder: 3\n---\n# Zebra\n\nText.\n')], 'zebra');
    expect(hits[0]?.entry.slug).toBe('zebra');
    expect(hits[0]?.snippet).toBeNull();
  });

  it('keeps a heading with no text of its own as a section, so a match on it links there', () => {
    const gamma = document('gamma', '---\ntitle: Gamma\nsummary: Fourth\ncategory: Reference\norder: 4\n---\n# Gamma\n\nIntro.\n\n## Installation\n\n### Windows\n\nRun it.\n');
    expect(gamma.sections.map((section) => section.heading?.id ?? null)).toEqual([null, 'installation', 'windows']);
    expect(searchDocuments([gamma], 'installation')[0]?.heading?.id).toBe('installation');
  });

  it('marks every term even when one term repeats often', () => {
    const delta = document('delta', `---\ntitle: Delta\nsummary: Fifth\ncategory: Reference\norder: 5\n---\n# Delta\n\n${'ab '.repeat(20)}cd\n`);
    const [hit] = searchDocuments([delta], 'ab cd');
    expect(hit?.snippet?.marks.map(([from, to]) => hit.snippet?.text.slice(from, to))).toContain('cd');
  });

  it('starts the snippet where it shows the most terms', () => {
    const epsilon = document('epsilon', `---\ntitle: Epsilon\nsummary: Sixth\ncategory: Reference\norder: 6\n---\n# Epsilon\n\nThe certificate comes first. ${'Filler words here. '.repeat(30)}Copy the certificate thumbprint.\n`);
    const [hit] = searchDocuments([epsilon], 'certificate thumbprint');
    expect(hit?.snippet?.marks.map(([from, to]) => hit.snippet?.text.slice(from, to))).toEqual(['certificate', 'thumbprint']);
  });

  it('shows the rarer term when no snippet fits every term', () => {
    const zeta = document('zeta', `---\ntitle: Zeta\nsummary: Seventh\ncategory: Reference\norder: 7\n---\n# Zeta\n\nThe certificate and the certificate. ${'Filler words here. '.repeat(30)}Copy the thumbprint.\n`);
    const [hit] = searchDocuments([zeta], 'certificate thumbprint');
    expect(hit?.snippet?.marks.map(([from, to]) => hit.snippet?.text.slice(from, to))).toEqual(['thumbprint']);
  });
});
