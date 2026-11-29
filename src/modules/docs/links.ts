// Docs link rules: "#heading" in this article, "doc:slug#heading" for another article, "app:module/path?query" for a tool.
export function resolveHref(href: string, slug: string): string | null {
  if (href.startsWith('#')) return href.length > 1 ? `#/docs/${slug}/${encodeURIComponent(href.slice(1))}` : null;
  if (href.startsWith('doc:')) {
    const [target = '', anchor] = href.slice(4).split('#');
    if (!/^[a-z0-9-]+$/.test(target)) return null;
    return anchor ? `#/docs/${target}/${encodeURIComponent(anchor)}` : `#/docs/${target}`;
  }
  if (href.startsWith('app:')) {
    const target = href.slice(4);
    return /^[a-z0-9-]+(?:\/[^?#\s]*)?(?:\?[^#\s]*)?$/.test(target) ? `#/${target}` : null;
  }
  if (/^(https?:|mailto:)/i.test(href)) return href;
  return null;
}
