import path from 'node:path'

import { projectRoot } from '@/core/skin/pack-paths'

import { sanitizeContentLocaleId } from '../content-locale-keys'

export type ContentLocaleScope =
  | 'layouts'
  | 'nav'
  | 'chrome'
  | 'events'
  | 'subscriptions'
  | 'marketplace'
  | 'pages'

export const CONTENT_LOCALE_SCOPES: readonly ContentLocaleScope[] = [
  'layouts',
  'nav',
  'chrome',
  'events',
  'subscriptions',
  'marketplace',
  'pages',
] as const

export function isContentLocaleScope(value: string): value is ContentLocaleScope {
  return (CONTENT_LOCALE_SCOPES as readonly string[]).includes(value)
}

export function getContentLocalesRoot(): string {
  // Runtime data, not source. A plain join makes Turbopack trace the whole repo and fail the build.
  return path.join(/* turbopackIgnore: true */ projectRoot(), 'data', 'content-locales')
}

export function getContentLocaleDir(locale: string): string {
  const code = sanitizeContentLocaleId(locale) || 'en'
  return path.join(/* turbopackIgnore: true */ getContentLocalesRoot(), code)
}

export function getContentLocaleScopeDir(locale: string, scope: ContentLocaleScope): string {
  return path.join(/* turbopackIgnore: true */ getContentLocaleDir(locale), scope)
}

export function getContentLocaleFilePath(
  locale: string,
  scope: ContentLocaleScope,
  ownerId: string,
): string {
  const id = sanitizeContentLocaleId(ownerId) || 'untitled'
  return path.join(/* turbopackIgnore: true */ getContentLocaleScopeDir(locale, scope), `${id}.json`)
}
