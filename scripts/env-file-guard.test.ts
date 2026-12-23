/**
 * Env file backup / restore. Temp dirs only — no live /etc/starforge.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  backupOverlayFile,
  envBackupPath,
  envFileLooksUsable,
  envPreviousBackupPath,
  guardEnvFile,
  migrateLegacyEnvFileIfMissing,
  restoreOverlayFileIfMissing,
} from './lib/env-file-guard.mts'

const USABLE = [
  'DATABASE_URL=postgresql://starforge:starforge@127.0.0.1:5432/starforge',
  'PAYLOAD_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-payload',
  'BETTER_AUTH_SECRET=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-better',
  'SF_PAY_CREDENTIALS_KEY=cccccccccccccccccccccccccccccccc-pay',
  'STARFORGE_MEDIA_STORAGE=s3',
  'S3_BUCKET=starforge-media',
  '',
].join('\n')

const PLACEHOLDER = [
  'DATABASE_URL=postgresql://starforge:starforge@127.0.0.1:5432/starforge',
  'PAYLOAD_SECRET=dev-only-change-me-to-a-long-random-string',
  'BETTER_AUTH_SECRET=dev-only-better-auth-secret-change-me',
  'SF_PAY_CREDENTIALS_KEY=dev-only-payments-credentials-key',
  '',
].join('\n')

function withTempEnv(run: (envFilePath: string) => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'sf-env-guard-'))
  try {
    run(path.join(dir, '.env'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('envFileLooksUsable', () => {
  it('pass: production secrets without placeholders are usable', () => {
    assert.equal(envFileLooksUsable(USABLE), true)
  })

  it('fail: .env.example placeholders are not usable', () => {
    assert.equal(envFileLooksUsable(PLACEHOLDER), false)
  })
})

describe('guardEnvFile', () => {
  it('pass: copies a usable env file to .bak', () => {
    withTempEnv((envFilePath) => {
      writeFileSync(envFilePath, USABLE, 'utf8')
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.ok, true)
      assert.equal(result.action, 'backed-up')
      assert.equal(readFileSync(envBackupPath(envFilePath), 'utf8'), USABLE)
    })
  })

  it('pass: restores a deleted env file from .bak', () => {
    withTempEnv((envFilePath) => {
      writeFileSync(envFilePath, USABLE, 'utf8')
      guardEnvFile({ envFilePath })
      rmSync(envFilePath)
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.ok, true)
      assert.equal(result.action, 'restored')
      assert.equal(readFileSync(envFilePath, 'utf8'), USABLE)
    })
  })

  it('pass: restores placeholder overwrite from .bak', () => {
    withTempEnv((envFilePath) => {
      writeFileSync(envFilePath, USABLE, 'utf8')
      guardEnvFile({ envFilePath })
      writeFileSync(envFilePath, PLACEHOLDER, 'utf8')
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.ok, true)
      assert.equal(result.action, 'restored')
      assert.equal(readFileSync(envFilePath, 'utf8'), USABLE)
    })
  })

  it('fail: missing env and missing backup stays missing', () => {
    withTempEnv((envFilePath) => {
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.ok, false)
      assert.equal(result.action, 'missing')
    })
  })

  it('pass: a later usable edit rotates the previous backup', () => {
    withTempEnv((envFilePath) => {
      writeFileSync(envFilePath, USABLE, 'utf8')
      guardEnvFile({ envFilePath })
      const edited = `${USABLE}S3_REGION=eu-central-1\n`
      writeFileSync(envFilePath, edited, 'utf8')
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.action, 'backed-up')
      assert.equal(readFileSync(envBackupPath(envFilePath), 'utf8'), edited)
      assert.equal(readFileSync(envPreviousBackupPath(envFilePath), 'utf8'), USABLE)
    })
  })
})

describe('overlay backup', () => {
  it('pass: restores a deleted .env.local from its copy', () => {
    withTempEnv((envFilePath) => {
      const overlayPath = path.join(path.dirname(envFilePath), '.env.local')
      writeFileSync(overlayPath, 'S3_BUCKET=starforge-media\n', 'utf8')
      backupOverlayFile(overlayPath)
      rmSync(overlayPath)
      assert.equal(restoreOverlayFileIfMissing(overlayPath), true)
      assert.equal(readFileSync(overlayPath, 'utf8'), 'S3_BUCKET=starforge-media\n')
    })
  })
})

describe('migrateLegacyEnvFileIfMissing', () => {
  it('pass: copies the legacy /etc file when install-dir .env is missing', () => {
    withTempEnv((envFilePath) => {
      const legacyPath = path.join(path.dirname(envFilePath), 'starforge.env')
      writeFileSync(legacyPath, USABLE, 'utf8')
      assert.equal(migrateLegacyEnvFileIfMissing({ envFilePath, legacyPath }), true)
      assert.equal(readFileSync(envFilePath, 'utf8'), USABLE)
      const result = guardEnvFile({ envFilePath })
      assert.equal(result.ok, true)
    })
  })

  it('fail: leaves an existing install-dir .env unchanged', () => {
    withTempEnv((envFilePath) => {
      const legacyPath = path.join(path.dirname(envFilePath), 'starforge.env')
      writeFileSync(envFilePath, USABLE, 'utf8')
      writeFileSync(legacyPath, PLACEHOLDER, 'utf8')
      assert.equal(migrateLegacyEnvFileIfMissing({ envFilePath, legacyPath }), false)
      assert.equal(readFileSync(envFilePath, 'utf8'), USABLE)
    })
  })
})
