/**
 * Settings → Modules daily check timer unit tests (M6).
 * Pure planner — no live systemd / systemctl.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
} from './lib/modules-check.mts'
import {
  MODULES_CHECK_ON_CALENDAR,
  MODULES_CHECK_SERVICE_UNIT_NAME,
  MODULES_CHECK_TIMER_UNIT_NAME,
  buildModulesCheckTimerUnits,
  modulesCheckUnitRunsModulesSync,
} from './lib/modules-check-timer.mts'
import { STARFORGE_SERVICE_USER } from './lib/install-core.mts'

const ABS_NODE = path.sep === '\\' ? 'C:\\Program Files\\nodejs\\node.exe' : '/usr/bin/node'
const ABS_INSTALL =
  path.sep === '\\' ? 'C:\\var\\www\\starforge' : '/var/www/starforge'

describe('modules-check timer argv matches Check now', () => {
  it('fails if the timer ExecStart argv differs from Check now', () => {
    const planned = buildModulesCheckTimerUnits({
      nodePath: ABS_NODE,
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)

    const now = planModulesCheckNowArgv({
      nodePath: ABS_NODE,
      workingDirectory: ABS_INSTALL,
    })
    const daily = planModulesCheckDailyArgv({
      nodePath: ABS_NODE,
      workingDirectory: ABS_INSTALL,
    })

    assert.deepEqual(
      planned.plan.check.argv,
      now.argv,
      'Timer ExecStart argv must match Check now',
    )
    assert.deepEqual(
      planned.plan.check.argv,
      daily.argv,
      'Timer ExecStart argv must match planModulesCheckDailyArgv',
    )
    assert.equal(planned.plan.execStart, now.argv.join(' '))
    assert.ok(planned.plan.serviceUnitText.includes(planned.plan.execStart))
  })
})

describe('modules-check timer unit does not run modules:sync', () => {
  it('fails if the timer unit text runs modules:sync', () => {
    const planned = buildModulesCheckTimerUnits({
      nodePath: ABS_NODE,
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)

    const combined = `${planned.plan.serviceUnitText}\n${planned.plan.timerUnitText}`
    assert.equal(
      modulesCheckUnitRunsModulesSync(combined),
      false,
      'Timer / check service unit must not run modules:sync',
    )
    assert.equal(planned.plan.runsModulesSync, false)
    assert.equal(planned.plan.changesAllowlist, false)
    assert.equal(planned.plan.downloadsCorePackage, false)
    assert.equal(planned.plan.restartsService, false)
    assert.ok(!/\bmodules:sync\b/.test(combined))
    assert.ok(!/\bsync-module-packages\b/.test(combined))
    assert.ok(!/@seraxes\/core/.test(combined))
    assert.ok(!/\bstarforge\.modules\.json\b/.test(combined))
    assert.ok(!/\bsystemctl\b/.test(combined))
    assert.ok(!/\bstarforge\.service\b/.test(combined))
  })

  it('pass: OnCalendar is daily and service is oneshot under the service user', () => {
    const planned = buildModulesCheckTimerUnits({
      nodePath: ABS_NODE,
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    assert.equal(planned.plan.onCalendar, MODULES_CHECK_ON_CALENDAR)
    assert.equal(planned.plan.serviceUnitName, MODULES_CHECK_SERVICE_UNIT_NAME)
    assert.equal(planned.plan.timerUnitName, MODULES_CHECK_TIMER_UNIT_NAME)
    assert.equal(planned.plan.user, STARFORGE_SERVICE_USER)
    assert.ok(planned.plan.timerUnitText.includes('OnCalendar=daily'))
    assert.ok(planned.plan.serviceUnitText.includes('Type=oneshot'))
    assert.ok(planned.plan.serviceUnitText.includes(`User=${STARFORGE_SERVICE_USER}`))
    assert.ok(planned.plan.serviceUnitText.includes(`WorkingDirectory=${ABS_INSTALL}`))
    assert.ok(!planned.plan.serviceUnitText.includes('ExecStartPre='))
    assert.ok(planned.plan.timerUnitText.includes('WantedBy=timers.target'))
  })

  it('fail: relative Node path is refused', () => {
    const planned = buildModulesCheckTimerUnits({
      nodePath: 'node',
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, false)
    assert.match(planned.detail, /absolute/i)
  })
})
