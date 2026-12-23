/**
 * TipTap serializes compact HTML. Source formatting (Enter between tags) is
 * kept when the two strings describe the same document.
 */
export function compactHtmlInterTagWhitespace(html: string): string {
  return html.replace(/>\s+</g, '><').trim()
}

export function htmlSourceMatchesDocument(source: string, documentHtml: string): boolean {
  if (!source.trim() && !documentHtml.trim()) return true
  return compactHtmlInterTagWhitespace(source) === compactHtmlInterTagWhitespace(documentHtml)
}

/** Prefer the formatted source when it still matches the visual document. */
export function pickHtmlSourceView(source: string, documentHtml: string): string {
  if (htmlSourceMatchesDocument(source, documentHtml)) return source
  return documentHtml
}
