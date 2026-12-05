/**
 * Resolve subject/body for an emit: one-shot override or template render.
 * Pure — no DB, no Mailer. Engine and unit tests share this.
 */

import { renderEmailTemplate } from './template-render'

export type EmitTemplateParts = {
  subject: string
  bodyText: string
  bodyHtml?: string
}

/**
 * When both one-shot fields are provided (including empty string), use them.
 * Otherwise render the stored template against the payload (today’s behaviour).
 */
export function resolveEmitContent(input: {
  template: EmitTemplateParts
  payload: Record<string, unknown>
  oneShotSubject?: string
  oneShotBody?: string
}): { subject: string; text: string; html?: string; usedOneShot: boolean } {
  const hasOneShot =
    input.oneShotSubject !== undefined && input.oneShotBody !== undefined
  if (hasOneShot) {
    const subject = (input.oneShotSubject ?? '').trim() || '(no subject)'
    return {
      subject,
      text: input.oneShotBody ?? '',
      html: undefined,
      usedOneShot: true,
    }
  }
  const rendered = renderEmailTemplate({
    subject: input.template.subject,
    bodyText: input.template.bodyText,
    bodyHtml: input.template.bodyHtml,
    payload: input.payload,
  })
  return { ...rendered, usedOneShot: false }
}
