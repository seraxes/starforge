import DOMPurify from 'isomorphic-dompurify'

/** SVG elements safe for an inline site mark (no scripts / foreignObject / animation). */
const SVG_ALLOWED_TAGS = [
  'svg',
  'g',
  'path',
  'circle',
  'rect',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'defs',
  'title',
  'desc',
  'use',
  'symbol',
  'clipPath',
  'mask',
  'linearGradient',
  'radialGradient',
  'stop',
  'text',
  'tspan',
]

const SVG_ALLOWED_ATTR = [
  'viewBox',
  'xmlns',
  'xmlns:xlink',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-opacity',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'transform',
  'opacity',
  'points',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'xlink:href',
  'href',
  'id',
  'class',
  'aria-hidden',
  'aria-label',
  'role',
  'focusable',
  'preserveAspectRatio',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
]

/**
 * Sanitize admin-pasted SVG for the site logo.
 * Empty / non-SVG input → empty string. Scripts and event handlers are stripped.
 */
export function sanitizeSiteLogoSvg(raw: string | null | undefined): string {
  if (raw == null) return ''
  const trimmed = String(raw).trim()
  if (!trimmed) return ''

  const cleaned = DOMPurify.sanitize(trimmed, {
    USE_PROFILES: { svg: true, svgFilters: false, html: false },
    ALLOWED_TAGS: SVG_ALLOWED_TAGS,
    ALLOWED_ATTR: SVG_ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      'script',
      'iframe',
      'object',
      'embed',
      'foreignObject',
      'animate',
      'animateTransform',
      'animateMotion',
      'set',
      'handler',
      'style',
    ],
    FORBID_ATTR: [
      'onerror',
      'onclick',
      'onload',
      'onmouseover',
      'onfocus',
      'onmouseenter',
      'onmouseleave',
    ],
  }).trim()

  if (!cleaned) return ''
  // Require a root <svg> so stray path fragments are not injected bare.
  if (!/^<svg[\s>]/i.test(cleaned)) return ''
  return cleaned
}
