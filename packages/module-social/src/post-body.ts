import { sanitizeRichHtml } from '@/modules/rich-editor/api.server'

/**
 * Persist only sanitized HTML. An empty sanitize stays empty — raw input is
 * never stored as a fallback.
 */
export function sanitizedSocialPostBody(raw: string | null | undefined): string {
  return sanitizeRichHtml(raw).trim()
}
