import { parseMarkdown, plainText, type Block, type Heading } from '../../core/markdown/markdown';
import { queryTerms, type ArticleEntry } from './entry';

export interface SearchSection {
  readonly heading: Heading | null;
  readonly text: string;
  readonly lower: string;
}

export interface SearchDocument {
  readonly entry: ArticleEntry;
  readonly sections: readonly SearchSection[];
}

export interface Snippet {
  readonly text: string;
  readonly marks: readonly (readonly [number, number])[];
}

export interface TextHit {
  readonly entry: ArticleEntry;
  readonly heading: Heading | null;
  readonly snippet: Snippet | null;
  readonly score: number;
}

const SNIPPET_BEFORE = 40;
const SNIPPET_LENGTH = 160;
const MAX_MARKS = 12;
const MAX_ANCHORS_PER_TERM = 32;
const MAX_TERMS = 8;

function blockText(block: Block): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return plainText(block.children);
    case 'code':
      return block.text;
    case 'list':
      return block.items.map((item) => item.blocks.map(blockText).join(' ')).join(' ');
    case 'quote':
    case 'callout':
      return block.blocks.map(blockText).join(' ');
    case 'table':
      return [...block.head, ...block.rows.flat()].map(plainText).join(' ');
    case 'rule':
      return '';
  }
}

function section(heading: Heading | null, parts: readonly string[]): SearchSection {
  const text = parts.join(' ').replace(/\s+/g, ' ').trim();
  const lower = text.toLowerCase();
  // Some characters change length when lowercased; then the snippet uses the lowercase text so the marks line up.
  return { heading, text: lower.length === text.length ? text : lower, lower };
}

// Splits an article into one section per level 2 or 3 heading, so a hit can link to the nearest heading.
export function buildSearchDocument(entry: ArticleEntry, body: string): SearchDocument {
  const anchors = new Map(entry.headings.map((heading) => [heading.id, heading]));
  const sections: SearchSection[] = [];
  let heading: Heading | null = null;
  let parts: string[] = [];
  for (const block of parseMarkdown(body).blocks) {
    if (block.type === 'heading' && block.level === 1) continue;
    const anchor = block.type === 'heading' ? anchors.get(block.id) : undefined;
    if (!anchor) {
      parts.push(blockText(block));
      continue;
    }
    // A heading with no text before the next heading still gets a section, so a match on it links there.
    if (parts.length > 0 || heading) sections.push(section(heading, parts));
    heading = anchor;
    parts = [];
  }
  if (parts.length > 0 || heading) sections.push(section(heading, parts));
  return { entry, sections };
}

function sectionScore(target: SearchSection, terms: readonly string[]): number {
  const heading = target.heading?.text.toLowerCase() ?? '';
  return terms.reduce((sum, term) => sum + (heading.includes(term) ? 3 : 0) + (target.lower.includes(term) ? 1 : 0), 0);
}

function bestSection(document: SearchDocument, terms: readonly string[]): SearchSection | null {
  let best: SearchSection | null = null;
  let bestScore = 0;
  for (const candidate of document.sections) {
    const score = sectionScore(candidate, terms);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

interface Range {
  readonly from: number;
  readonly to: number;
}

// Finds the run of matches that fits in one snippet and shows the most terms. The rarity bonus stays below
// one term, so it only breaks ties: a snippet that fits fewer terms shows the most specific ones.
// The earliest run wins a tie.
function bestRange(lower: string, terms: readonly string[]): Range | null {
  const hits: { readonly from: number; readonly to: number; readonly term: number }[] = [];
  const weights: number[] = [];
  for (const [termIndex, term] of terms.entries()) {
    // Every occurrence counts towards rarity; only the first few become anchors, to bound the scan below.
    let count = 0;
    for (let index = lower.indexOf(term); index >= 0; index = lower.indexOf(term, index + term.length)) {
      if (count < MAX_ANCHORS_PER_TERM) hits.push({ from: index, to: index + term.length, term: termIndex });
      count += 1;
    }
    weights.push(count > 0 ? 1 + 1 / (count * terms.length) : 0);
  }
  hits.sort((a, b) => a.from - b.from);
  let best: Range | null = null;
  let bestScore = 0;
  for (const [index, hit] of hits.entries()) {
    const seen = new Set<number>();
    let to = hit.to;
    for (let position = index; position < hits.length; position += 1) {
      const next = hits[position];
      if (!next || next.from - hit.from >= SNIPPET_LENGTH) break;
      // Hits are sorted by start, not end: a long term can overrun while a shorter one after it still fits.
      if (next.to - hit.from > SNIPPET_LENGTH) continue;
      seen.add(next.term);
      to = Math.max(to, next.to);
    }
    const score = [...seen].reduce((sum, term) => sum + (weights[term] ?? 0), 0);
    if (score <= bestScore) continue;
    best = { from: hit.from, to };
    bestScore = score;
  }
  return best;
}

export function buildSnippet(target: SearchSection, terms: readonly string[]): Snippet | null {
  const range = bestRange(target.lower, terms);
  if (!range) return null;
  // Centre the matches, with at most SNIPPET_BEFORE characters of lead-in.
  const lead = Math.min(SNIPPET_BEFORE, Math.floor((SNIPPET_LENGTH - (range.to - range.from)) / 2));
  let start = Math.max(0, range.from - lead);
  if (start > 0) {
    const space = target.text.indexOf(' ', start);
    if (space >= 0 && space < range.from) start = space + 1;
  }
  const end = Math.min(target.text.length, start + SNIPPET_LENGTH);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < target.text.length ? '…' : '';
  const window = target.lower.slice(start, end);
  const marks: [number, number][] = [];
  // Each term gets its own share of marks, so a common first term cannot crowd out the others.
  const perTerm = Math.max(1, Math.floor(MAX_MARKS / terms.length));
  for (const term of terms) {
    let count = 0;
    for (let index = window.indexOf(term); index >= 0 && count < perTerm; index = window.indexOf(term, index + term.length)) {
      marks.push([prefix.length + index, prefix.length + index + term.length]);
      count += 1;
    }
  }
  return { text: `${prefix}${target.text.slice(start, end)}${suffix}`, marks: mergeRanges(marks) };
}

function mergeRanges(ranges: readonly (readonly [number, number])[]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

// Every term must appear in the article. Title matches rank first, then summary and category, headings, and body text.
export function searchDocuments(documents: readonly SearchDocument[], query: string, limit = 40): TextHit[] {
  const terms = queryTerms(query).slice(0, MAX_TERMS);
  if (terms.length === 0) return [];
  const matches: { readonly document: SearchDocument; readonly score: number }[] = [];
  for (const document of documents) {
    const { entry } = document;
    const title = entry.title.toLowerCase();
    const about = `${entry.summary} ${entry.category}`.toLowerCase();
    let score = 0;
    let matched = true;
    for (const term of terms) {
      if (title.includes(term)) score += 10;
      else if (about.includes(term)) score += 4;
      else if (entry.headings.some((heading) => heading.text.toLowerCase().includes(term))) score += 2;
      else if (document.sections.some((candidate) => candidate.lower.includes(term))) score += 1;
      else {
        matched = false;
        break;
      }
    }
    if (matched) matches.push({ document, score });
  }
  // Rank first, then build snippets only for the hits that are shown.
  return matches
    .sort((a, b) => b.score - a.score || a.document.entry.title.localeCompare(b.document.entry.title))
    .slice(0, limit)
    .map(({ document, score }) => {
      if (score >= terms.length * 10) return { entry: document.entry, heading: null, snippet: null, score };
      const best = bestSection(document, terms);
      return { entry: document.entry, heading: best?.heading ?? null, snippet: best ? buildSnippet(best, terms) : null, score };
    });
}
