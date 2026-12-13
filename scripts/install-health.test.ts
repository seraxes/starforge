/**
 * Installer loopback identity: done only on a match, rollback on timeout
 * or a failed start. No live systemd or HTTP.
 */
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import { planModulesApplySteps } from './lib/modules-apply.mts'
import {
  failedDirForTarget,
  previousDirForTarget,
  releaseDirForTarget,
} from './lib/install-update.mts'
import {
  INSTALL_IDENTITY_MISSING,
  INSTALL_IDENTITY_TIMEOUT,
  LOOPBACK_INSTALL_HEALTH_URL,
  fetchLoopbackInstallHealth,
  pollInstallIdentity,
  readInstallIdentityFile,
} from './lib/install-health.mts'
import { modulesTaskProgressPath } from './lib/modules-task-progress.mts'
import { runStagedPackApply } from './lib/pack-apply-release.mts'

function writeIdentity(dir: string, buildId: string, modules: string[]): void {
  const folder = path.join(dir, 'src', 'generated')
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    path.join(folder, 'install-identity.json'),
    `${JSON.stringify({ buildId, modules })}\n`,
    'utf8',
  )
}

describe('loopback install poll', () => {
  it('pass: the installer calls 127.0.0.1:3000 without forwarded headers', async () => {
    assert.equal(LOOPBACK_INSTALL_HEALTH_URL, 'http://127.0.0.1:3000/api/health/install')
    let seenUrl = ''
    let forwarded: string | null = 'unset'
    const body = await fetchLoopbackInstallHealth(LOOPBACK_INSTALL_HEALTH_URL, async (url, init) => {
      seenUrl = String(url)
      const headers = new Headers(init?.headers)
      forwarded = headers.get('x-forwarded-for')
      assert.equal(headers.get('x-forwarded-proto'), null)
      assert.equal(headers.get('x-forwarded-host'), null)
      return new Response(
        JSON.stringify({ ok: true, buildId: 'build-new', modules: ['notice-bar'] }),
        { status: 200 },
      )
    })
    assert.equal(seenUrl, LOOPBACK_INSTALL_HEALTH_URL)
    assert.equal(forwarded, null)
    assert.equal(
      (body as { buildId?: string }).buildId,
      'build-new',
    )
  })

  it('pass: a 502 HTML body stays in the poll until the new process matches', async () => {
    let calls = 0
    const result = await pollInstallIdentity({
      expected: { buildId: 'build-new', modules: ['notice-bar'] },
      tries: 3,
      gapMs: 0,
      sleep: async () => undefined,
      probe: async () => {
        calls += 1
        if (calls < 3) return '<html>502 Bad Gateway</html>'
        return { ok: true, buildId: 'build-new', modules: ['notice-bar'] }
      },
    })
    assert.equal(result.ok, true)
    assert.equal(calls, 3)
  })

  it('fail: timeout when the build id never matches', async () => {
    const result = await pollInstallIdentity({
      expected: { buildId: 'build-new', modules: ['notice-bar'] },
      tries: 2,
      gapMs: 0,
      sleep: async () => undefined,
      probe: async () => ({ ok: true, buildId: 'build-old', modules: ['notice-bar'] }),
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.match(result.detail, new RegExp(INSTALL_IDENTITY_TIMEOUT))
    assert.match(result.detail, /build id mismatch/)
  })
})

describe('pack apply install identity', () => {
  it('pass: progress done only when the release build id and allowlist ids match', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-id-match-'))
    const target = path.join(root, 'install')
    const expected = { buildId: 'build-new', modules: ['notice-bar', 'product:media'] }
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), '{"modules":["live"]}\n')
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      let confirmed = ''
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'install', target: 'notice-bar' },
        confirmIdentity: async (identity) => {
          confirmed = `${identity.buildId}:${[...identity.modules].join(',')}`
          return { ok: true }
        },
        runners: {
          modulesSync: () => undefined,
          build: (cwd) => {
            writeIdentity(cwd, expected.buildId, [...expected.modules])
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => undefined,
          stopService: () => undefined,
          startService: () => undefined,
        },
      })
      assert.equal(ran.ok, true)
      assert.equal(confirmed, 'build-new:notice-bar,product:media')
      const progress = JSON.parse(readFileSync(modulesTaskProgressPath(target), 'utf8')) as {
        state?: string
      }
      assert.equal(progress.state, 'done')
      assert.equal(readFileSync(path.join(target, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.equal(existsSync(failedDirForTarget(target)), false)
      assert.equal(
        readInstallIdentityFile(target)?.buildId,
        'build-new',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: identity timeout renames the new tree aside, starts the old service, and writes failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-id-timeout-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      mkdirSync(path.join(target, '.starforge'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      writeFileSync(path.join(target, '.starforge', 'note'), 'keep-state')
      let starts = 0
      let restarts = 0
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'install', target: 'notice-bar' },
        confirmIdentity: async () => ({
          ok: false,
          detail: `${INSTALL_IDENTITY_TIMEOUT} (build id mismatch)`,
        }),
        runners: {
          modulesSync: () => undefined,
          build: (cwd) => {
            writeIdentity(cwd, 'build-new', ['notice-bar'])
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => undefined,
          stopService: () => undefined,
          startService: () => {
            starts += 1
          },
          restartService: () => {
            restarts += 1
          },
        },
      })
      const failedDir = failedDirForTarget(target)
      assert.equal(ran.ok, false)
      assert.match(ran.detail, new RegExp(INSTALL_IDENTITY_TIMEOUT))
      assert.equal(starts, 1)
      assert.equal(restarts, 1)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'marker.txt')), false)
      assert.equal(readFileSync(path.join(failedDir, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(path.join(failedDir, 'media')), false)
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.equal(existsSync(path.join(previousDirForTarget(target), 'src')), false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      const progress = JSON.parse(readFileSync(modulesTaskProgressPath(target), 'utf8')) as {
        state?: string
      }
      assert.equal(progress.state, 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a failed start keeps .failed, starts the old service, and does not write done', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-id-start-'))
    const target = path.join(root, 'install')
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), '{"modules":["live"]}\n')
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      let starts = 0
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'update', target: 'notice-bar' },
        confirmIdentity: async () => {
          throw new Error('confirm must not run after a failed start')
        },
        runners: {
          modulesSync: () => undefined,
          build: (cwd) => {
            writeIdentity(cwd, 'build-new', ['notice-bar'])
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => undefined,
          stopService: () => undefined,
          startService: () => {
            starts += 1
            if (starts === 1) throw new Error('start failed')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /start failed/)
      assert.equal(starts, 2)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(readFileSync(path.join(failedDirForTarget(target), 'src', 'marker.txt'), 'utf8'), 'release')
      const progress = JSON.parse(readFileSync(modulesTaskProgressPath(target), 'utf8')) as {
        state?: string
      }
      assert.equal(progress.state, 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a missing build identity does not stop the service and writes failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-id-missing-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(path.join(target, 'src'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'install', target: 'notice-bar' },
        runners: {
          modulesSync: () => undefined,
          build: () => {
            calls.push('build')
          },
          migrate: () => {
            calls.push('migrate')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, new RegExp(INSTALL_IDENTITY_MISSING))
      assert.deepEqual(calls, ['build'])
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      const progress = JSON.parse(readFileSync(modulesTaskProgressPath(target), 'utf8')) as {
        state?: string
      }
      assert.equal(progress.state, 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
