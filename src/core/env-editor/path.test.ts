import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'

import { getEnvEditorFilePath } from './path'
import { getEnvEditorWriteMode } from './mode'

describe('getEnvEditorFilePath', () => {
  it('pass: STARFORGE_ENV_FILE wins', () => {
    assert.equal(
      getEnvEditorFilePath(
        { STARFORGE_ENV_FILE: '/var/www/starforge/.env', NODE_ENV: 'production' },
        '/tmp/app',
      ),
      '/var/www/starforge/.env',
    )
  })

  it('pass: production without STARFORGE_ENV_FILE uses install .env', () => {
    assert.equal(
      getEnvEditorFilePath({ NODE_ENV: 'production' }, '/var/www/starforge'),
      path.join('/var/www/starforge', '.env'),
    )
  })

  it('pass: local dev uses .env.local', () => {
    assert.equal(
      getEnvEditorFilePath({ NODE_ENV: 'development' }, '/repo'),
      path.join('/repo', '.env.local'),
    )
  })
})

describe('getEnvEditorWriteMode', () => {
  it('pass: unset production is writable', () => {
    const env = process.env as { NODE_ENV?: string; STARFORGE_ENV_EDITOR?: string }
    const previousNode = env.NODE_ENV
    const previousEditor = env.STARFORGE_ENV_EDITOR
    env.NODE_ENV = 'production'
    delete env.STARFORGE_ENV_EDITOR
    try {
      assert.equal(getEnvEditorWriteMode(), 'write')
    } finally {
      if (previousNode === undefined) delete env.NODE_ENV
      else env.NODE_ENV = previousNode
      if (previousEditor === undefined) delete env.STARFORGE_ENV_EDITOR
      else env.STARFORGE_ENV_EDITOR = previousEditor
    }
  })

  it('fail: readonly override blocks writes', () => {
    const previous = process.env.STARFORGE_ENV_EDITOR
    process.env.STARFORGE_ENV_EDITOR = 'readonly'
    try {
      assert.equal(getEnvEditorWriteMode(), 'readonly')
    } finally {
      if (previous === undefined) delete process.env.STARFORGE_ENV_EDITOR
      else process.env.STARFORGE_ENV_EDITOR = previous
    }
  })
})
