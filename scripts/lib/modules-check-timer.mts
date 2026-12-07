/**
 * Settings → Modules daily check timer (M6).
 *
 * Pure planner — returns systemd unit text the way `buildSystemdUnit` plans
 * starforge.service. Callers may write the files; this module does not install
 * systemd, call systemctl, or run from the Next process.
 *
 * The oneshot service ExecStart is `planModulesCheckDailyArgv` (identical to
 * Check now). The timer uses OnCalendar=daily. The unit does not run
 * modules:sync, does not download @seraxes/core, does not change
 * starforge.modules.json, and does not restart the service.
 */

import path from 'node:path'

import {
  STARFORGE_SERVICE_USER,
  type InstallResult,
} from './install-core.mts'
import { assertAbsoluteNodePath } from './install-service.mts'
import {
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
  type ModulesCheckCommand,
} from '../../src/core/modules/modules-admin/check-argv.ts'

export const MODULES_CHECK_SERVICE_UNIT_NAME = 'starforge-modules-check.service'
export const MODULES_CHECK_TIMER_UNIT_NAME = 'starforge-modules-check.timer'
export const DEFAULT_MODULES_CHECK_SERVICE_UNIT_PATH =
  `/etc/systemd/system/${MODULES_CHECK_SERVICE_UNIT_NAME}`
export const DEFAULT_MODULES_CHECK_TIMER_UNIT_PATH =
  `/etc/systemd/system/${MODULES_CHECK_TIMER_UNIT_NAME}`
export const MODULES_CHECK_ON_CALENDAR = 'daily' as const

export type ModulesCheckTimerPlan = {
  serviceUnitName: typeof MODULES_CHECK_SERVICE_UNIT_NAME
  timerUnitName: typeof MODULES_CHECK_TIMER_UNIT_NAME
  serviceUnitPath: string
  timerUnitPath: string
  user: typeof STARFORGE_SERVICE_USER
  workingDirectory: string
  nodePath: string
  /** Joined ExecStart line from planModulesCheckDailyArgv. */
  execStart: string
  /** Same planned check as Check now / daily argv. */
  check: ModulesCheckCommand
  onCalendar: typeof MODULES_CHECK_ON_CALENDAR
  /** Structural flags — always false for a check. */
  changesAllowlist: false
  runsModulesSync: false
  downloadsCorePackage: false
  restartsService: false
  serviceUnitText: string
  timerUnitText: string
}

/**
 * Build the oneshot service + daily timer unit texts.
 * ExecStart comes from planModulesCheckDailyArgv (must match Check now).
 */
export function buildModulesCheckTimerUnits(opts: {
  nodePath: string
  installDir: string
  serviceUnitPath?: string
  timerUnitPath?: string
}): InstallResult & { plan?: ModulesCheckTimerPlan } {
  const nodeCheck = assertAbsoluteNodePath(opts.nodePath)
  if (!nodeCheck.ok) return { ok: false, detail: nodeCheck.detail }

  const installDir = opts.installDir.trim()
  if (!installDir || !path.isAbsolute(installDir)) {
    return {
      ok: false,
      detail: `Install directory must be absolute (got ${opts.installDir})`,
    }
  }

  const nodePath = opts.nodePath.trim()
  const workingDirectory = path.resolve(installDir)
  const check = planModulesCheckDailyArgv({
    nodePath,
    workingDirectory,
  })
  const nowCheck = planModulesCheckNowArgv({
    nodePath,
    workingDirectory,
  })

  if (check.argv.join('\0') !== nowCheck.argv.join('\0')) {
    return {
      ok: false,
      detail: 'Daily timer argv must match Check now argv',
    }
  }

  const execStart = check.argv.join(' ')
  const serviceUnitPath =
    opts.serviceUnitPath || DEFAULT_MODULES_CHECK_SERVICE_UNIT_PATH
  const timerUnitPath = opts.timerUnitPath || DEFAULT_MODULES_CHECK_TIMER_UNIT_PATH

  const serviceUnitText = [
    '[Unit]',
    'Description=Starforge modules catalog check',
    'After=network.target',
    '',
    '[Service]',
    'Type=oneshot',
    `User=${STARFORGE_SERVICE_USER}`,
    `Group=${STARFORGE_SERVICE_USER}`,
    `WorkingDirectory=${workingDirectory}`,
    `ExecStart=${execStart}`,
    '',
  ].join('\n')

  const timerUnitText = [
    '[Unit]',
    'Description=Daily Starforge modules catalog check',
    '',
    '[Timer]',
    `OnCalendar=${MODULES_CHECK_ON_CALENDAR}`,
    'Persistent=true',
    '',
    '[Install]',
    'WantedBy=timers.target',
    '',
  ].join('\n')

  const combinedText = `${serviceUnitText}\n${timerUnitText}`
  if (modulesCheckUnitRunsModulesSync(combinedText)) {
    return {
      ok: false,
      detail: 'Modules check timer units must not run modules:sync',
    }
  }
  if (check.runsModulesSync || check.changesAllowlist || check.downloadsCorePackage || check.restartsService) {
    return {
      ok: false,
      detail: 'Modules check must not sync, change the allowlist, download Core, or restart',
    }
  }
  if (!serviceUnitText.includes(nodePath)) {
    return {
      ok: false,
      detail: 'Modules check service ExecStart must include the absolute Node path',
    }
  }
  if (!timerUnitText.includes(`OnCalendar=${MODULES_CHECK_ON_CALENDAR}`)) {
    return { ok: false, detail: 'Modules check timer must use OnCalendar=daily' }
  }

  return {
    ok: true,
    detail: 'Modules check timer units ready',
    plan: {
      serviceUnitName: MODULES_CHECK_SERVICE_UNIT_NAME,
      timerUnitName: MODULES_CHECK_TIMER_UNIT_NAME,
      serviceUnitPath,
      timerUnitPath,
      user: STARFORGE_SERVICE_USER,
      workingDirectory,
      nodePath,
      execStart,
      check,
      onCalendar: MODULES_CHECK_ON_CALENDAR,
      changesAllowlist: false,
      runsModulesSync: false,
      downloadsCorePackage: false,
      restartsService: false,
      serviceUnitText,
      timerUnitText,
    },
  }
}

/** True when unit text would invoke modules:sync (forbidden for the check). */
export function modulesCheckUnitRunsModulesSync(unitText: string): boolean {
  return /\bmodules:sync\b/.test(unitText) || /\bsync-module-packages\b/.test(unitText)
}
