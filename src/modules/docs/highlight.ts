import { el } from '../../core/dom';

// Marks the search terms in an article, as a browser's find does. A long article keeps at most MAX_MARKS marks.
const MAX_MARKS = 300;
const MARK_CLASS = 'docs-hit';
const CURRENT_CLASS = 'is-current';

// The places of the terms in a text, case ignored, without overlaps.
export function findRanges(text: string, terms: readonly string[]): [number, number][] {
  const lower = text.toLowerCase();
  // Lowercasing can change the length of some characters; then the places would not line up.
  if (lower.length !== text.length) return [];
  const ranges: [number, number][] = [];
  for (const term of terms) {
    if (!term) continue;
    for (let index = lower.indexOf(term); index >= 0 && ranges.length < MAX_MARKS; index = lower.indexOf(term, index + term.length)) {
      ranges.push([index, index + term.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [from, to] of ranges) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

export function clearHighlights(root: HTMLElement): void {
  for (const mark of root.querySelectorAll(`mark.${MARK_CLASS}`)) {
    mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
  }
  root.normalize();
}

// Returns the marks in document order.
export function highlightTerms(root: HTMLElement, terms: readonly string[]): HTMLElement[] {
  clearHighlights(root);
  if (terms.length === 0) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.data.trim()) nodes.push(node);
  }
  const marks: HTMLElement[] = [];
  for (const node of nodes) {
    if (marks.length >= MAX_MARKS) break;
    const ranges = findRanges(node.data, terms).slice(0, MAX_MARKS - marks.length);
    if (ranges.length === 0) continue;
    const parts: Node[] = [];
    let position = 0;
    for (const [from, to] of ranges) {
      if (from > position) parts.push(document.createTextNode(node.data.slice(position, from)));
      const mark = el('mark', { class: MARK_CLASS, text: node.data.slice(from, to) });
      marks.push(mark);
      parts.push(mark);
      position = to;
    }
    if (position < node.data.length) parts.push(document.createTextNode(node.data.slice(position)));
    node.replaceWith(...parts);
  }
  return marks;
}

// The first mark after the heading with this ID (the section of the search hit), or the first mark.
export function firstMarkIn(root: HTMLElement, marks: readonly HTMLElement[], headingId: string): HTMLElement | null {
  const heading = headingId ? root.querySelector<HTMLElement>(`[id="${CSS.escape(headingId)}"]`) : null;
  if (!heading) return marks[0] ?? null;
  return marks.find((mark) => heading.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING) ?? marks[0] ?? null;
}

export function setCurrentMark(marks: readonly HTMLElement[], current: HTMLElement | null): void {
  for (const mark of marks) mark.classList.toggle(CURRENT_CLASS, mark === current);
}
