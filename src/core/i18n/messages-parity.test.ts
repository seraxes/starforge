import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Dot paths of every leaf, including nested objects under Auth and sibling namespaces. */
export function collectLeafPaths(value: unknown, prefix = ''): string[] {
  if (!isRecord(value)) {
    return prefix ? [prefix] : []
  }
  const paths: string[] = []
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isRecord(child)) {
      const nested = collectLeafPaths(child, path)
      paths.push(...(nested.length > 0 ? nested : [path]))
    } else {
      paths.push(path)
    }
  }
  return paths.sort()
}

export function assertSameLeaves(en: unknown, hu: unknown): void {
  const enLeaves = collectLeafPaths(en)
  const huLeaves = collectLeafPaths(hu)
  const onlyEn = enLeaves.filter((key) => !huLeaves.includes(key))
  const onlyHu = huLeaves.filter((key) => !enLeaves.includes(key))
  if (onlyEn.length > 0 || onlyHu.length > 0) {
    assert.fail(
      `Message leaf mismatch.\nOnly in en: ${onlyEn.join(', ') || '(none)'}\nOnly in hu: ${onlyHu.join(', ') || '(none)'}`,
    )
  }
}

function loadCatalog(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(dir, 'messages', file), 'utf8')) as Record<string, unknown>
}

describe('core message packs', () => {
  it('keeps the same nested leaves and a Hungarian register heading', () => {
    const en = loadCatalog('en.json')
    const hu = loadCatalog('hu.json')
    assertSameLeaves(en, hu)

    const enAuth = en.Auth
    const huAuth = hu.Auth
    assert.ok(isRecord(enAuth) && isRecord(huAuth))
    const enHeading = enAuth.registerHeading
    const huHeading = huAuth.registerHeading
    assert.equal(enHeading, 'Create account')
    assert.equal(typeof huHeading, 'string')
    assert.notEqual(huHeading, enHeading)
    assert.notEqual(huHeading, 'Create account')
  })

  it('fails when a nested leaf exists in only one catalog', () => {
    const onlyHu = {
      en: {
        Auth: { signIn: 'Sign in', registerHeading: 'Create account' },
        Layout: { banner: 'Offline' },
      },
      hu: {
        Auth: { signIn: 'Bejelentkezés', registerHeading: 'Fiók létrehozása' },
        Layout: { banner: 'Offline', extra: 'csak hu' },
      },
    }
    assert.deepEqual(Object.keys(onlyHu.en).sort(), Object.keys(onlyHu.hu).sort())
    assert.deepEqual(Object.keys(onlyHu.en.Auth).sort(), Object.keys(onlyHu.hu.Auth).sort())
    assert.throws(() => assertSameLeaves(onlyHu.en, onlyHu.hu), /Layout\.extra/)

    const onlyEn = {
      en: { Auth: { signIn: 'Sign in', registerHeading: 'Create account' } },
      hu: { Auth: { signIn: 'Bejelentkezés' } },
    }
    assert.deepEqual(Object.keys(onlyEn.en).sort(), Object.keys(onlyEn.hu).sort())
    assert.throws(() => assertSameLeaves(onlyEn.en, onlyEn.hu), /Auth\.registerHeading/)
  })
})
