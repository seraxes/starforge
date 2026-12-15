/**
 * Pack-apply release copy: disk refuse, reflink argv, cache seed.
 * No live systemd or npm.
 */
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import { APP_OOM_SCORE_ADJUST } from './lib/install-service.mts'
import { releaseDirForTarget } from './lib/install-update.mts'
import { planModulesApplySteps } from './lib/modules-apply.mts'
import {
  BUILD_HEAP_FLOOR_MB,
  BUILD_HEAP_MB,
  BUILD_MEMORY_HEADROOM_MB,
  BUILD_MEMORY_LEAVE_BEHIND_MB,
  BUILD_MEMORY_RESERVE_MB,
  COMPILE_CPU_WEIGHT,
  COMPILE_NATIVE_OVERHEAD_MB,
  COMPILE_NICE,
  COMPILE_OOM_SCORE_ADJUST,
  PACK_APPLY_RELEASE_EXCLUDES,
  assessReleaseCopyDisk,
  compileArgsSetMemoryMax,
  compileExecPlans,
  compileMemoryHighForHeap,
  compileMemoryMaxKillsBuild,
  compileScopeProperties,
  compileYieldArgv,
  resolveBuildHeapMb,
  scopeUnitRejectsProperty,
  copyLiveTreeToRelease,
  measureReleaseCopyDisk,
  releaseCopyArgvHardlinks,
  releaseCopyArgvUsesReflink,
  releaseCopyCpArgv,
  releaseCopyDiskRequirement,
  runStagedPackApply,
} from './lib/pack-apply-release.mts'

describe('pack-apply release disk', () => {
  it('pass: free disk equal to live plus release plus one previous is enough', () => {
    const sizes = { liveTreeBytes: 100, releaseCopyBytes: 80, previousBytes: 70 }
    const required = releaseCopyDiskRequirement(sizes)
    assert.equal(required, 250)
    const gate = assessReleaseCopyDisk({ ...sizes, freeBytes: required })
    assert.equal(gate.ok, true)
    if (!gate.ok) return
    assert.equal(gate.requiredBytes, required)
  })

  it('fail: one byte under the three-tree requirement refuses', () => {
    const sizes = { liveTreeBytes: 100, releaseCopyBytes: 80, previousBytes: 70 }
    const required = releaseCopyDiskRequirement(sizes)
    const gate = assessReleaseCopyDisk({ ...sizes, freeBytes: required - 1 })
    assert.equal(gate.ok, false)
    if (gate.ok) return
    assert.equal(gate.requiredBytes, required)
    assert.match(gate.detail, /Not enough free disk/)
    assert.match(gate.detail, /one previous/)
  })

  it('fail: copy does not start when free disk cannot hold the three trees', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-release-disk-'))
    const target = path.join(root, 'install')
    try {
      mkdirSync(target, { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), '{"modules":["live"]}\n')
      assert.throws(
        () =>
          copyLiveTreeToRelease(target, {
            disk: {
              freeBytes: 1,
              liveTreeBytes: 5,
              releaseCopyBytes: 5,
              previousBytes: 5,
            },
          }),
        /Not enough free disk/,
      )
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(
        readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'),
        '{"modules":["live"]}\n',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: staged apply refuses disk before the copy and does not stop', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-release-disk-run-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(target, { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      let copied = false
      let stopped = false
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        diskProbe: () => ({
          freeBytes: 10,
          liveTreeBytes: 100,
          releaseCopyBytes: 80,
          previousBytes: 70,
        }),
        runners: {
          copyRelease: () => {
            copied = true
          },
          modulesSync: () => {},
          build: () => {},
          migrate: () => {},
          stopService: () => {
            stopped = true
          },
          startService: () => {},
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /Not enough free disk/)
      assert.equal(copied, false)
      assert.equal(stopped, false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('pack-apply release copy', () => {
  it('pass: reflink argv copies node_modules without a hardlink flag', () => {
    const from = '/var/www/starforge/node_modules'
    const to = '/var/www/starforge.release/node_modules'
    const argv = releaseCopyCpArgv(from, to)
    assert.deepEqual(argv, ['cp', '-a', '--reflink=auto', from, to])
    assert.equal(releaseCopyArgvUsesReflink(argv), true)
    assert.equal(releaseCopyArgvHardlinks(argv), false)
    const other = releaseCopyCpArgv('/var/www/starforge/src', '/var/www/starforge.release/src')
    assert.deepEqual(other.slice(0, 3), argv.slice(0, 3))
  })

  it('fail: a hardlink cp argv is not a release copy', () => {
    const linked = ['cp', '-al', '--reflink=auto', '/live/node_modules', '/release/node_modules']
    assert.equal(releaseCopyArgvHardlinks(linked), true)
    assert.equal(releaseCopyArgvUsesReflink(linked), false)
    assert.equal(releaseCopyArgvHardlinks(['cp', '-a', '--link', 'a', 'b']), true)
    assert.equal(releaseCopyArgvHardlinks(['cp', '-a', '--link=auto', 'a', 'b']), true)
  })

  it('pass: copy seeds .next/cache, copies public, and leaves media on the live tree', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-release-copy-'))
    const target = path.join(root, 'install')
    const mediaBody = '0123456789'
    const cacheBody = 'cache-bytes'
    const publicBody = 'brand'
    const srcBody = 'src'
    const allowBody = '{"modules":["live"]}\n'
    const stateBody = 'state'
    try {
      mkdirSync(path.join(target, 'media'), { recursive: true })
      mkdirSync(path.join(target, '.next', 'cache', 'webpack'), { recursive: true })
      mkdirSync(path.join(target, 'public'), { recursive: true })
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, '.starforge'), { recursive: true })
      mkdirSync(path.join(target, 'node_modules', 'pkg'), { recursive: true })
      writeFileSync(path.join(target, 'media', 'photo.jpg'), mediaBody)
      writeFileSync(path.join(target, '.next', 'cache', 'webpack', 'pack'), cacheBody)
      writeFileSync(path.join(target, 'public', 'brand.txt'), publicBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), srcBody)
      writeFileSync(path.join(target, 'starforge.modules.json'), allowBody)
      writeFileSync(path.join(target, '.starforge', 'note'), stateBody)
      writeFileSync(path.join(target, 'node_modules', 'pkg', 'index.js'), 'nm')

      const excludes: readonly string[] = PACK_APPLY_RELEASE_EXCLUDES
      assert.equal(excludes.includes('public'), false)
      assert.equal(excludes.includes('media'), true)
      assert.equal(excludes.includes('.starforge'), true)

      const measured = measureReleaseCopyDisk(target)
      const mediaBytes = Buffer.byteLength(mediaBody)
      const stateBytes = Buffer.byteLength(stateBody)
      assert.equal(measured.releaseCopyBytes, measured.liveTreeBytes - mediaBytes - stateBytes)
      assert.equal(
        measured.previousBytes,
        Buffer.byteLength(cacheBody) +
          Buffer.byteLength(publicBody) +
          Buffer.byteLength(srcBody) +
          Buffer.byteLength(allowBody) +
          Buffer.byteLength('nm'),
      )
      const required = releaseCopyDiskRequirement(measured)
      assert.equal(
        assessReleaseCopyDisk({ ...measured, freeBytes: required - 1 }).ok,
        false,
      )

      copyLiveTreeToRelease(target, {
        disk: { ...measured, freeBytes: required },
      })
      const release = releaseDirForTarget(target)
      assert.equal(
        readFileSync(path.join(release, '.next', 'cache', 'webpack', 'pack'), 'utf8'),
        cacheBody,
      )
      assert.equal(existsSync(path.join(release, 'media')), false)
      assert.equal(existsSync(path.join(release, '.starforge')), false)
      assert.equal(readFileSync(path.join(release, 'public', 'brand.txt'), 'utf8'), publicBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), mediaBody)

      const liveNm = path.join(target, 'node_modules', 'pkg', 'index.js')
      const releaseNm = path.join(release, 'node_modules', 'pkg', 'index.js')
      assert.equal(readFileSync(releaseNm, 'utf8'), 'nm')
      const liveStat = statSync(liveNm)
      const releaseStat = statSync(releaseNm)
      assert.equal(liveStat.nlink, 1)
      assert.equal(releaseStat.nlink, 1)
      if (liveStat.ino !== 0 && releaseStat.ino !== 0) {
        assert.notEqual(liveStat.ino, releaseStat.ino)
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('pack-apply build memory', () => {
  const mb = 1024 * 1024

  it('pass: large MemAvailable yields heap above the floor and MemoryHigh tracks heap', () => {
    assert.equal(BUILD_MEMORY_RESERVE_MB, 2048)
    assert.equal(BUILD_MEMORY_HEADROOM_MB, 1024)
    assert.equal(BUILD_MEMORY_LEAVE_BEHIND_MB, 3072)
    const availableBytes = 11 * 1024 * mb
    const heapMb = resolveBuildHeapMb(availableBytes)
    assert.equal(heapMb, 11 * 1024 - BUILD_MEMORY_LEAVE_BEHIND_MB)
    assert.ok(heapMb > BUILD_HEAP_FLOOR_MB)
    assert.equal(compileMemoryHighForHeap(heapMb), `${heapMb + COMPILE_NATIVE_OVERHEAD_MB}M`)
    const props = compileScopeProperties(availableBytes)
    assert.deepEqual(props, [
      `CPUWeight=${COMPILE_CPU_WEIGHT}`,
      `MemoryHigh=${compileMemoryHighForHeap(heapMb)}`,
    ])
  })

  it('fail: low MemAvailable keeps the 2048 MB floor', () => {
    assert.equal(resolveBuildHeapMb(2 * 1024 * mb), BUILD_HEAP_FLOOR_MB)
    assert.equal(resolveBuildHeapMb(BUILD_MEMORY_LEAVE_BEHIND_MB * mb), BUILD_HEAP_FLOOR_MB)
    assert.equal(resolveBuildHeapMb(0), BUILD_HEAP_FLOOR_MB)
    assert.equal(BUILD_HEAP_MB, BUILD_HEAP_FLOOR_MB)
  })
})

describe('pack-apply compile scope', () => {
  const fixtureAvailableBytes = 11 * 1024 * 1024 * 1024

  it('pass: compile scope is low priority, yields to the app, and sets MemoryHigh from free RAM', () => {
    assert.ok(COMPILE_OOM_SCORE_ADJUST > APP_OOM_SCORE_ADJUST)
    assert.equal(APP_OOM_SCORE_ADJUST, -500)
    assert.equal(COMPILE_CPU_WEIGHT, 1)
    const heapMb = resolveBuildHeapMb(fixtureAvailableBytes)
    const memoryHigh = compileMemoryHighForHeap(heapMb)
    assert.deepEqual(compileScopeProperties(fixtureAvailableBytes), [
      `CPUWeight=${COMPILE_CPU_WEIGHT}`,
      `MemoryHigh=${memoryHigh}`,
    ])
    const plans = compileExecPlans('npm', ['run', 'build'], fixtureAvailableBytes)
    assert.equal(plans[0]?.command, 'systemd-run')
    const scope = plans[0]?.args ?? []
    assert.ok(scope.includes('--scope'))
    assert.ok(scope.includes('--uid=starforge'))
    assert.ok(scope.includes(`CPUWeight=${COMPILE_CPU_WEIGHT}`))
    assert.ok(scope.includes(`MemoryHigh=${memoryHigh}`))
    assert.equal(scope.includes(`Nice=${COMPILE_NICE}`), false)
    assert.equal(scope.includes(`OOMScoreAdjust=${COMPILE_OOM_SCORE_ADJUST}`), false)
    const separator = scope.indexOf('--')
    assert.deepEqual(scope.slice(separator + 1), compileYieldArgv('npm', ['run', 'build']))
    const yieldArgv = compileYieldArgv('npm', ['run', 'modules:sync'])
    assert.equal(yieldArgv[0], '/bin/sh')
    assert.match(yieldArgv[2] ?? '', /oom_score_adj/)
    assert.match(yieldArgv[2] ?? '', new RegExp(`exec nice -n ${COMPILE_NICE}`))
    assert.ok(yieldArgv[2]?.includes(String(COMPILE_OOM_SCORE_ADJUST)))
    assert.deepEqual(yieldArgv.slice(4), ['npm', 'run', 'modules:sync'])
    assert.equal(compileArgsSetMemoryMax(scope), false)
    assert.equal(plans[1]?.command, 'nice')
    assert.ok(plans[1]?.args.includes('-n'))
    assert.ok(plans[1]?.args.includes(String(COMPILE_NICE)))
    assert.equal(compileArgsSetMemoryMax(plans[1]?.args ?? []), false)
  })

  it('fail: Nice= and OOMScoreAdjust= are not scope properties', () => {
    const memoryHigh = compileMemoryHighForHeap(resolveBuildHeapMb(fixtureAvailableBytes))
    assert.equal(scopeUnitRejectsProperty(`Nice=${COMPILE_NICE}`), true)
    assert.equal(scopeUnitRejectsProperty(`OOMScoreAdjust=${COMPILE_OOM_SCORE_ADJUST}`), true)
    assert.equal(scopeUnitRejectsProperty('LimitNOFILE=1024'), true)
    assert.equal(scopeUnitRejectsProperty(`CPUWeight=${COMPILE_CPU_WEIGHT}`), false)
    assert.equal(scopeUnitRejectsProperty(`MemoryHigh=${memoryHigh}`), false)
    for (const property of compileScopeProperties(fixtureAvailableBytes)) {
      assert.equal(scopeUnitRejectsProperty(property), false)
    }
  })

  it('fail: a MemoryMax at or under the heap plus native overhead kills the build', () => {
    assert.equal(compileMemoryMaxKillsBuild(BUILD_HEAP_FLOOR_MB), true)
    assert.equal(compileMemoryMaxKillsBuild(BUILD_HEAP_FLOOR_MB + COMPILE_NATIVE_OVERHEAD_MB), true)
    assert.equal(
      compileMemoryMaxKillsBuild(BUILD_HEAP_FLOOR_MB + COMPILE_NATIVE_OVERHEAD_MB + 1),
      false,
    )
    const largeHeap = resolveBuildHeapMb(fixtureAvailableBytes)
    assert.equal(compileMemoryMaxKillsBuild(largeHeap + COMPILE_NATIVE_OVERHEAD_MB, largeHeap), true)
    assert.equal(
      compileMemoryMaxKillsBuild(largeHeap + COMPILE_NATIVE_OVERHEAD_MB + 1, largeHeap),
      false,
    )
    assert.equal(compileArgsSetMemoryMax(['-p', 'MemoryMax=2048M']), true)
    assert.equal(compileArgsSetMemoryMax(compileScopeProperties(fixtureAvailableBytes)), false)
  })
})
