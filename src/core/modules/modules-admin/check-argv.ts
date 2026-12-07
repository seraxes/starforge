/**
 * Planned argv for Settings → Modules check (M2).
 * Check now and the daily timer share this.
 * Systemd unit text: `scripts/lib/modules-check-timer.mts` (M6).
 */

import path from 'node:path'

export const MODULES_CHECK_SCRIPT = 'scripts/modules-check.mts'
export const MODULES_CHECK_TSX_CLI = path.join(
  'node_modules',
  'tsx',
  'dist',
  'cli.mjs',
)

export type ModulesCheckArgvOpts = {
  /** Absolute Node binary (timer / host helper). Defaults to `process.execPath`. */
  nodePath?: string
  /** Install / app working directory. Defaults to `.` (relative argv paths). */
  workingDirectory?: string
}

export type ModulesCheckCommand = {
  command: string
  args: readonly string[]
  /** `[command, ...args]` — Check now and the daily timer must share this. */
  argv: readonly string[]
  workingDirectory: string
  script: typeof MODULES_CHECK_SCRIPT
  /** Structural flags — always false for a check. */
  changesAllowlist: false
  runsModulesSync: false
  downloadsCorePackage: false
  restartsService: false
}

/**
 * Planned argv for Check now and the daily timer. Same function for both.
 * The unit file (M6) and the host.sock `modules-check` helper must use this.
 */
export function planModulesCheckArgv(
  opts: ModulesCheckArgvOpts = {},
): ModulesCheckCommand {
  const workingDirectory = opts.workingDirectory?.trim() || '.'
  const command = opts.nodePath?.trim() || process.execPath
  const scriptPath = path.join(workingDirectory, MODULES_CHECK_SCRIPT)
  const tsxCli = path.join(workingDirectory, MODULES_CHECK_TSX_CLI)
  const args = [tsxCli, scriptPath] as const
  return {
    command,
    args,
    argv: [command, ...args],
    workingDirectory,
    script: MODULES_CHECK_SCRIPT,
    changesAllowlist: false,
    runsModulesSync: false,
    downloadsCorePackage: false,
    restartsService: false,
  }
}

/** Check now uses the planned check argv. */
export function planModulesCheckNowArgv(
  opts: ModulesCheckArgvOpts = {},
): ModulesCheckCommand {
  return planModulesCheckArgv(opts)
}

/** Daily timer uses the same planned check argv as Check now. */
export function planModulesCheckDailyArgv(
  opts: ModulesCheckArgvOpts = {},
): ModulesCheckCommand {
  return planModulesCheckArgv(opts)
}
