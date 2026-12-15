/**
 * Pack Install, Update, and Remove on `<install>.release`.
 *
 * Copy the live tree except `media/` and `.starforge/`. Write the new
 * allowlist only inside the release. `modules:sync` and `npm run build`
 * run there as `starforge` (the caller’s runners) while the live process
 * keeps serving. After the build exits 0: stop, `db:migrate`
 * (`PACK_APPLY_MIGRATE_WINDOW` is `after-build-stopped`), rename-exchange
 * including the allowlist, start. When an install identity is required,
 * progress done is written only after the loopback check reports that
 * build's id and the allowlist ids compiled into the registry. A timeout
 * or a failed start renames the new tree to `.failed`, puts `.previous`
 * back, starts the old service, and writes progress failed.
 *
 * The copy is `cp -a --reflink=auto` (a normal copy when the filesystem
 * cannot reflink). It does not hardlink `node_modules`. `media/` and
 * `.starforge/` stay on the live tree. `.next/cache` is seeded into the
 * release so the build can reuse it. Member uploads are `media/`. No
 * runtime writer stores member files under `public/` (content locales are
 * `data/content-locales`, skins are `data/skins`, the env overlay is
 * `.env.local`), so `public/` is copied.
 *
 * The copy does not start unless free disk can hold the live tree, the
 * release copy, and one `.previous`. Reflink savings are not assumed.
 *
 * `modules:sync` and `npm run build` run there as `starforge` at low CPU
 * priority. The compile scope sets cgroup `CPUWeight` below the default
 * and `MemoryHigh` to heap + native overhead from free RAM (see
 * `build-memory.mts`). It does not set `MemoryMax` under that heap.
 * `Nice=` and `OOMScoreAdjust=` are process settings: a scope rejects
 * them with `Unknown assignment` and never starts the command. The child
 * raises `oom_score_adj` and execs under `nice` instead.
 *
 * A failed copy, allowlist write, sync, or build deletes `.release`, does
 * not stop the service, and leaves the live allowlist untouched. A disk
 * refuse does not create a release. A failure after stop uses
 * `restoreLiveFromPrevious` (same allowlist flag) and starts the old service.
 *
 * Core update does not use this runner. Its exchange leaves
 * `includeAllowlist` unset so the live allowlist stays.
 */

import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

import type { ModulesApplyAllowlistFile, ModulesApplyStep } from '../../src/core/modules/modules-admin/apply-plan.ts'
import type { InstallIdentity } from '../../src/core/health/install-identity.ts'
import { STARFORGE_SERVICE_USER } from './install-core.mts'
import {
  INSTALL_IDENTITY_DID_NOT_RUN,
  confirmInstallIdentity,
  installIdentityGateRequired,
  loadInstallIdentityForGate,
  noteInstallOutcome,
  type InstallIdentityConfirm,
  type InstallOutcomeProgress,
} from './install-health.mts'
import {
  BUILD_HEAP_FLOOR_MB,
  COMPILE_NATIVE_OVERHEAD_MB,
  compileMemoryHighForHeap,
  readAvailableMemoryBytes,
  resolveBuildHeapMb,
} from './build-memory.mts'
import { APP_OOM_SCORE_ADJUST } from './install-service.mts'
import {
  UPDATE_EXCHANGE_NAMES,
  exchangeReleaseIntoLive,
  previousDirForTarget,
  releaseDirForTarget,
  restoreLiveFromPrevious,
} from './install-update.mts'

export {
  BUILD_HEAP_FLOOR_MB,
  BUILD_HEAP_MB,
  BUILD_MEMORY_HEADROOM_MB,
  BUILD_MEMORY_LEAVE_BEHIND_MB,
  BUILD_MEMORY_RESERVE_MB,
  COMPILE_NATIVE_OVERHEAD_MB,
  compileMemoryHighForHeap,
  readAvailableMemoryBytes,
  resolveBuildHeapMb,
  resolveBuildHeapMbFromHost,
} from './build-memory.mts'

/**
 * Top-level names that stay on the live tree. Uploads live in `media/`.
 * `public/` is not in this list: no runtime writer stores member files there.
 */
export const PACK_APPLY_RELEASE_EXCLUDES = ['media', '.starforge'] as const

/** Seeded into the release so `npm run build` can reuse the compile cache. */
export const PACK_APPLY_NEXT_CACHE_REL = path.join('.next', 'cache')

/** Lowest CPU priority. The live site keeps the CPU. */
export const COMPILE_NICE = 19
/**
 * Cgroup weight for the scope. Default is 100. Under contention the live
 * service keeps the CPU. Idle CPU still goes to the build. Process `nice`
 * does not change this share against a sibling service.
 */
export const COMPILE_CPU_WEIGHT = 1
/**
 * Higher than `APP_OOM_SCORE_ADJUST` (-500). The kernel kills the compiler
 * before `starforge.service`. Written to the child, not as a scope property.
 */
export const COMPILE_OOM_SCORE_ADJUST = 500

/**
 * Process settings a transient scope cannot apply. `systemd-run --scope -p`
 * exits with `Unknown assignment` and the command never starts.
 */
export function scopeUnitRejectsProperty(property: string): boolean {
  return (
    property.startsWith('Nice=') ||
    property.startsWith('OOMScoreAdjust=') ||
    /^Limit[A-Z]/.test(property)
  )
}

/**
 * Scope units do not apply `Nice=` or `OOMScoreAdjust=`. The child raises its
 * own oom score (an unprivileged increase; a refused write still continues)
 * and execs under `nice`. `$0` is a label. `"$@"` is the real command.
 * systemd-run expands `${NAME}` / `$NAME`, not `$@`.
 */
export function compileYieldArgv(command: string, args: readonly string[]): string[] {
  const script = [
    `printf %s\\n ${COMPILE_OOM_SCORE_ADJUST} >/proc/self/oom_score_adj 2>/dev/null || true`,
    `exec nice -n ${COMPILE_NICE} "$@"`,
  ].join('; ')
  return ['/bin/sh', '-c', script, 'starforge-compile', command, ...args]
}

const RELEASE_EXCLUDE_NAMES = new Set<string>(PACK_APPLY_RELEASE_EXCLUDES)

export type StagedPackApplyRunners = {
  /** Override for tests. Default copies the live tree into `.release`. */
  copyRelease?: (targetDir: string) => void | Promise<void>
  modulesSync: (cwd: string) => void | Promise<void>
  build: (cwd: string) => void | Promise<void>
  migrate: (cwd: string) => void | Promise<void>
  stopService: () => void | Promise<void>
  startService: () => void | Promise<void>
  /**
   * After a failed switch the unit is already active. `systemctl start`
   * does not replace that process. Callers pass `systemctl restart`.
   */
  restartService?: () => void | Promise<void>
  applyOwnership?: (targetDir: string) => void | Promise<void>
  /**
   * Override for tests. Default is `exchangeReleaseIntoLive` with
   * `includeAllowlist: true`.
   */
  exchange?: (opts: {
    targetDir: string
    releaseDir: string
    previousDir: string
    includeAllowlist: true
  }) => void | Promise<void>
  log?: (message: string) => void
}

export type StagedPackApplyResult =
  | { ok: true; detail: string }
  | { ok: false; detail: string }

function errorDetail(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

const RELEASE_COPY_HARDLINK_ARGS = new Set(['-l', '--link', '-al'])

/** `cp -a --reflink=auto <from> <to>`. Same argv for `node_modules` — never a hardlink. */
export function releaseCopyCpArgv(from: string, to: string): string[] {
  return ['cp', '-a', '--reflink=auto', from, to]
}

export function releaseCopyArgvHardlinks(argv: readonly string[]): boolean {
  return argv.some(
    (arg) =>
      RELEASE_COPY_HARDLINK_ARGS.has(arg) ||
      arg === '--link' ||
      arg.startsWith('--link='),
  )
}

export function releaseCopyArgvUsesReflink(argv: readonly string[]): boolean {
  return (
    argv[0] === 'cp' &&
    argv.includes('-a') &&
    argv.includes('--reflink=auto') &&
    !releaseCopyArgvHardlinks(argv)
  )
}

export type ReleaseCopyDiskBytes = {
  freeBytes: number
  liveTreeBytes: number
  releaseCopyBytes: number
  previousBytes: number
}

/** Free disk must hold the live tree, the release copy, and one previous generation. */
export function releaseCopyDiskRequirement(sizes: {
  liveTreeBytes: number
  releaseCopyBytes: number
  previousBytes: number
}): number {
  return sizes.liveTreeBytes + sizes.releaseCopyBytes + sizes.previousBytes
}

export function assessReleaseCopyDisk(
  probe: ReleaseCopyDiskBytes,
): { ok: true; requiredBytes: number } | { ok: false; requiredBytes: number; detail: string } {
  const requiredBytes = releaseCopyDiskRequirement(probe)
  const usable =
    Number.isFinite(probe.freeBytes) &&
    Number.isFinite(probe.liveTreeBytes) &&
    Number.isFinite(probe.releaseCopyBytes) &&
    Number.isFinite(probe.previousBytes) &&
    probe.freeBytes >= 0 &&
    probe.liveTreeBytes >= 0 &&
    probe.releaseCopyBytes >= 0 &&
    probe.previousBytes >= 0
  if (!usable || probe.freeBytes < requiredBytes) {
    const have = Number.isFinite(probe.freeBytes) ? String(probe.freeBytes) : 'unknown'
    return {
      ok: false,
      requiredBytes,
      detail: `Not enough free disk for the live tree, the release copy, and one previous (need ${requiredBytes} bytes, have ${have})`,
    }
  }
  return { ok: true, requiredBytes }
}

function freeDiskBytes(dir: string): number {
  const st = statfsSync(dir)
  const bytes = BigInt(st.bavail) * BigInt(st.bsize)
  const max = BigInt(Number.MAX_SAFE_INTEGER)
  return bytes > max ? Number.MAX_SAFE_INTEGER : Number(bytes)
}

function treeBytes(abs: string): number {
  let st
  try {
    st = lstatSync(abs)
  } catch {
    return 0
  }
  if (st.isSymbolicLink()) return 0
  if (st.isDirectory()) return directoryBytes(abs, null)
  if (st.isFile()) return st.size
  return 0
}

function directoryBytes(abs: string, skipTop: ReadonlySet<string> | null): number {
  let entries
  try {
    entries = readdirSync(abs, { withFileTypes: true })
  } catch {
    return 0
  }
  let total = 0
  for (const entry of entries) {
    if (skipTop?.has(entry.name)) continue
    total += treeBytes(path.join(abs, entry.name))
  }
  return total
}

/** One previous generation: the names exchange parks, including the allowlist. */
function previousGenerationBytes(targetDir: string): number {
  const names = [...UPDATE_EXCHANGE_NAMES, 'starforge.modules.json']
  let total = 0
  for (const name of names) {
    total += treeBytes(path.join(targetDir, name))
  }
  return total
}

export function measureReleaseCopyDisk(targetDir: string): ReleaseCopyDiskBytes {
  return {
    freeBytes: freeDiskBytes(targetDir),
    liveTreeBytes: directoryBytes(targetDir, null),
    releaseCopyBytes: directoryBytes(targetDir, RELEASE_EXCLUDE_NAMES),
    previousBytes: previousGenerationBytes(targetDir),
  }
}

/**
 * A MemoryMax at or under the heap plus native overhead kills the build.
 * The compile scope does not set one. `MemoryHigh` tracks heap + overhead.
 * `heapMb` defaults to the floor so a max at or under floor+overhead always
 * counts as fatal; pass the resolved heap when checking a larger build.
 */
export function compileMemoryMaxKillsBuild(
  memoryMaxMb: number,
  heapMb: number = BUILD_HEAP_FLOOR_MB,
): boolean {
  return memoryMaxMb <= heapMb + COMPILE_NATIVE_OVERHEAD_MB
}

export function compileArgsSetMemoryMax(args: readonly string[]): boolean {
  return args.some((arg) => arg === 'MemoryMax' || arg.startsWith('MemoryMax='))
}

/**
 * Cgroup settings only. `CPUWeight` below the default, `MemoryHigh` from the
 * resolved heap (or `availableBytes` when injected for tests). No `Nice=`,
 * no `OOMScoreAdjust=`, no `MemoryMax`.
 */
export function compileScopeProperties(availableBytes?: number): readonly string[] {
  if (!(COMPILE_OOM_SCORE_ADJUST > APP_OOM_SCORE_ADJUST)) {
    throw new Error(
      'Compiler OOMScoreAdjust must be higher than starforge.service so the kernel prefers the compiler',
    )
  }
  if (!(Number.isInteger(COMPILE_CPU_WEIGHT) && COMPILE_CPU_WEIGHT >= 1 && COMPILE_CPU_WEIGHT < 100)) {
    throw new Error('Compile CPUWeight must be an integer from 1 through 99')
  }
  const heapMb = resolveBuildHeapMb(
    availableBytes === undefined ? readAvailableMemoryBytes() : availableBytes,
  )
  const memoryHigh = compileMemoryHighForHeap(heapMb)
  const properties = [
    `CPUWeight=${COMPILE_CPU_WEIGHT}`,
    `MemoryHigh=${memoryHigh}`,
  ] as const
  if (properties.some((property) => scopeUnitRejectsProperty(property))) {
    throw new Error(
      'Compile scope must not set Nice=, OOMScoreAdjust=, or Limit* (a scope rejects them before the command starts)',
    )
  }
  if (compileArgsSetMemoryMax(properties)) {
    throw new Error('Compile scope must not set MemoryMax under the build heap')
  }
  return properties
}

/**
 * Root runs sync and build in a transient scope as `starforge`.
 * Fallback is `nice` plus `runuser` when `systemd-run` is missing.
 * That fallback still does not set MemoryMax. It also does not write
 * oom_score_adj; the default 0 is still above the service's -500.
 */
export function compileExecPlans(
  command: string,
  args: string[],
  availableBytes?: number,
): { command: string; args: string[] }[] {
  const propArgs = compileScopeProperties(availableBytes).flatMap((property) => ['-p', property])
  const plans = [
    {
      command: 'systemd-run',
      args: [
        '--scope',
        '--quiet',
        '--collect',
        `--uid=${STARFORGE_SERVICE_USER}`,
        `--gid=${STARFORGE_SERVICE_USER}`,
        ...propArgs,
        '--',
        ...compileYieldArgv(command, args),
      ],
    },
    {
      command: 'nice',
      args: [
        '-n',
        String(COMPILE_NICE),
        'runuser',
        '-u',
        STARFORGE_SERVICE_USER,
        '--',
        command,
        ...args,
      ],
    },
    {
      command: 'nice',
      args: [
        '-n',
        String(COMPILE_NICE),
        'sudo',
        '-u',
        STARFORGE_SERVICE_USER,
        '--preserve-env=NODE_AUTH_TOKEN,HOME,npm_config_cache',
        '--',
        command,
        ...args,
      ],
    },
  ]
  for (const plan of plans) {
    if (compileArgsSetMemoryMax(plan.args)) {
      throw new Error('Compile scope must not set MemoryMax under the build heap')
    }
  }
  return plans
}

function copyEntry(from: string, to: string): void {
  if (process.platform === 'win32') {
    cpSync(from, to, { recursive: true, dereference: false })
    return
  }
  const argv = releaseCopyCpArgv(from, to)
  const reflink = spawnSync(argv[0] ?? 'cp', argv.slice(1), {
    encoding: 'utf8',
  })
  if (reflink.status === 0) return
  if (reflink.error && (reflink.error as NodeJS.ErrnoException).code === 'ENOENT') {
    cpSync(from, to, { recursive: true, dereference: false })
    return
  }
  const plain = spawnSync('cp', ['-a', from, to], { encoding: 'utf8' })
  if (plain.status === 0) return
  const detail =
    (typeof reflink.stderr === 'string' && reflink.stderr.trim()) ||
    (typeof plain.stderr === 'string' && plain.stderr.trim()) ||
    reflink.error?.message ||
    plain.error?.message ||
    `exit ${plain.status ?? reflink.status ?? 'unknown'}`
  throw new Error(`cp ${from} failed: ${detail}`)
}

function seedNextCache(targetDir: string, releaseDir: string): void {
  const from = path.join(targetDir, PACK_APPLY_NEXT_CACHE_REL)
  if (!existsSync(from)) return
  const to = path.join(releaseDir, PACK_APPLY_NEXT_CACHE_REL)
  if (existsSync(to)) return
  mkdirSync(path.dirname(to), { recursive: true })
  copyEntry(from, to)
}

/**
 * Copy `<targetDir>` to `<targetDir>.release`. Skips top-level `media/` and
 * `.starforge/`. Does not hardlink `node_modules`. Seeds `.next/cache`.
 * Refuses before creating the release when free disk cannot hold the live
 * tree, the release copy, and one `.previous`. On a failed copy the partial
 * release is removed.
 */
export function copyLiveTreeToRelease(
  targetDir: string,
  opts?: { disk?: ReleaseCopyDiskBytes },
): string {
  const disk = opts?.disk ?? measureReleaseCopyDisk(targetDir)
  const gate = assessReleaseCopyDisk(disk)
  if (!gate.ok) {
    throw new Error(gate.detail)
  }
  const releaseDir = releaseDirForTarget(targetDir)
  rmSync(releaseDir, { recursive: true, force: true })
  mkdirSync(releaseDir, { recursive: true })
  let entries
  try {
    entries = readdirSync(targetDir, { withFileTypes: true })
  } catch (err) {
    rmSync(releaseDir, { recursive: true, force: true })
    throw err
  }
  try {
    for (const entry of entries) {
      if (RELEASE_EXCLUDE_NAMES.has(entry.name)) continue
      copyEntry(path.join(targetDir, entry.name), path.join(releaseDir, entry.name))
    }
    seedNextCache(targetDir, releaseDir)
  } catch (err) {
    rmSync(releaseDir, { recursive: true, force: true })
    throw err
  }
  return releaseDir
}

function allowlistBody(file: ModulesApplyAllowlistFile): string {
  return `${JSON.stringify(file, null, 2)}\n`
}

/**
 * Run one successful pack plan on the release tree. `beforeRelease` (npm view)
 * runs before any release directory is created. Steps come from
 * `planModulesApplySteps`.
 */
export async function runStagedPackApply(opts: {
  targetDir: string
  steps: readonly ModulesApplyStep[]
  nextAllowlist: ModulesApplyAllowlistFile
  /**
   * Production sets this. The build must have written install-identity.json
   * in the release. Done is written only when the loopback check matches.
   */
  requireInstallIdentity?: boolean
  /** Test double for the loopback poll. Default polls 127.0.0.1:3000. */
  confirmIdentity?: InstallIdentityConfirm
  /** When set, done or failed is written on the install progress file. */
  progress?: InstallOutcomeProgress
  /**
   * Floor is enforced by the planner before this runs. npm view belongs
   * here, before the copy. `{ ok: false }` does not create a release and
   * does not stop the service.
   */
  beforeRelease?: () =>
    | { ok: true }
    | { ok: false; detail: string }
    | Promise<{ ok: true } | { ok: false; detail: string }>
  /** Override for tests. Default measures the live tree and free disk. */
  diskProbe?: () => ReleaseCopyDiskBytes | Promise<ReleaseCopyDiskBytes>
  runners: StagedPackApplyRunners
  onPhase?: (phase: ModulesApplyStep['phase']) => void
}): Promise<StagedPackApplyResult> {
  const log = opts.runners.log ?? (() => {})
  const releaseDir = releaseDirForTarget(opts.targetDir)
  const previousDir = previousDirForTarget(opts.targetDir)

  if (opts.beforeRelease) {
    const gate = await opts.beforeRelease()
    if (!gate.ok) return gate
  }

  let stopped = false
  let expectedIdentity: InstallIdentity | null = null
  let identityMatched = false
  const identityRequired = installIdentityGateRequired(opts)

  const dispatch = async (step: ModulesApplyStep): Promise<void> => {
    switch (step.phase) {
      case 'copy-release': {
        const disk = opts.diskProbe
          ? await opts.diskProbe()
          : measureReleaseCopyDisk(opts.targetDir)
        const gate = assessReleaseCopyDisk(disk)
        if (!gate.ok) throw new Error(gate.detail)
        if (opts.runners.copyRelease) {
          await opts.runners.copyRelease(opts.targetDir)
        } else {
          copyLiveTreeToRelease(opts.targetDir, { disk })
        }
        return
      }
      case 'write-allowlist':
        writeFileSync(
          path.join(releaseDir, 'starforge.modules.json'),
          allowlistBody(opts.nextAllowlist),
          'utf8',
        )
        return
      case 'modules-sync':
        await opts.runners.modulesSync(releaseDir)
        return
      case 'build':
        await opts.runners.build(releaseDir)
        {
          const loaded = loadInstallIdentityForGate(releaseDir, identityRequired)
          if (!loaded.ok) throw new Error(loaded.detail)
          expectedIdentity = loaded.identity
        }
        return
      case 'stop-service':
        await opts.runners.stopService()
        return
      case 'db-migrate':
        await opts.runners.migrate(releaseDir)
        return
      case 'exchange': {
        const exchange =
          opts.runners.exchange ??
          ((args) => {
            exchangeReleaseIntoLive(args)
          })
        await exchange({
          targetDir: opts.targetDir,
          releaseDir,
          previousDir,
          includeAllowlist: true,
        })
        return
      }
      case 'start-service':
        await opts.runners.applyOwnership?.(opts.targetDir)
        rmSync(releaseDir, { recursive: true, force: true })
        await opts.runners.startService()
        if (expectedIdentity) {
          const confirmed = await confirmInstallIdentity(expectedIdentity, opts.confirmIdentity)
          if (!confirmed.ok) throw new Error(confirmed.detail)
          identityMatched = true
        }
        return
      default: {
        const unknown: never = step.phase
        throw new Error(`Unknown pack apply phase: ${String(unknown)}`)
      }
    }
  }

  try {
    for (const step of opts.steps) {
      opts.onPhase?.(step.phase)
      await dispatch(step)
      if (step.phase === 'stop-service') stopped = true
    }
    if (identityRequired && !identityMatched) {
      throw new Error(INSTALL_IDENTITY_DID_NOT_RUN)
    }
    if (identityMatched) noteInstallOutcome(opts.progress, 'done')
    return { ok: true, detail: 'Pack apply exchanged the release into the live directory' }
  } catch (err) {
    const detail = errorDetail(err)
    if (!stopped) {
      rmSync(releaseDir, { recursive: true, force: true })
      noteInstallOutcome(opts.progress, 'failed', detail)
      return { ok: false, detail }
    }
    try {
      restoreLiveFromPrevious({
        targetDir: opts.targetDir,
        previousDir,
        includeAllowlist: true,
      })
      log('Switch failed — put the previous tree back into the live directory')
    } catch (restoreErr) {
      log(`Switch restore failed: ${errorDetail(restoreErr)}`)
    }
    rmSync(releaseDir, { recursive: true, force: true })
    try {
      const resume = opts.runners.restartService ?? opts.runners.startService
      await resume()
    } catch (startErr) {
      log(`restart after failed switch: ${errorDetail(startErr)}`)
    }
    noteInstallOutcome(opts.progress, 'failed', detail)
    return { ok: false, detail }
  }
}
