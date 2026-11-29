/**
 * Fails when a module message pack has keys in only one locale file.
 * Run: npm run verify:i18n-parity
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')

function parityForPack(moduleDir: string, packLabel: string): void {
  const messagesDir = join(root, 'src/modules', moduleDir, 'messages')
  if (!existsSync(messagesDir)) return
  const files = readdirSync(messagesDir).filter((f) => f.endsWith('.json'))
  const locales = new Map<string, Set<string>>()
  for (const file of files) {
    const locale = file.replace(/\.json$/, '')
    const raw = JSON.parse(readFileSync(join(messagesDir, file), 'utf8')) as Record<string, unknown>
    locales.set(locale, new Set(Object.keys(raw)))
  }
  const entries = [...locales.entries()]
  if (entries.length < 2) return
  const [firstLocale, firstKeys] = entries[0]!
  for (const [locale, keys] of entries.slice(1)) {
    for (const key of firstKeys) {
      assert.ok(keys.has(key), `${packLabel}: ${locale}.json missing key ${key} (present in ${firstLocale})`)
    }
    for (const key of keys) {
      assert.ok(firstKeys.has(key), `${packLabel}: ${firstLocale}.json missing key ${key} (present in ${locale})`)
    }
  }
}

parityForPack('subscriptions', 'product:subscriptions')
console.log('verify:i18n-parity ok')