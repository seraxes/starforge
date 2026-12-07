/**
 * Installer preflight unit tests (I1).
 * Injected probes — no live Postgres/Redis/nginx required.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  MIN_FREE_RAM_BYTES,
  checkNginx,
  checkNode,
  checkPostgres,
  checkRam,
  databaseHost,
  checkRedis,
  isLoopbackOnlyBind,
  nodeVersionSatisfiesEngines,
  runPreflight,
  type PreflightProbes,
} from './lib/install-preflight.mts'

function passingProbes(overrides: Partial<PreflightProbes> = {}): PreflightProbes {
  return {
    node: { version: 'v22.23.4' },
    postgres: {
      version: '16.4',
      acceptsConnection: true,
      listenAddresses: ['127.0.0.1'],
    },
    redis: {
      version: '7.2.5',
      ping: 'PONG',
      bindAddresses: ['127.0.0.1'],
    },
    nginx: {
      version: '1.18.0',
      binaryRuns: true,
      serviceUp: true,
    },
    ram: { freeBytes: MIN_FREE_RAM_BYTES },
    ...overrides,
  }
}

describe('install-preflight node engines', () => {
  it('pass: Node 22.23.4 satisfies ^22.23.4', () => {
    assert.equal(nodeVersionSatisfiesEngines('v22.23.4'), true)
    assert.equal(checkNode({ version: '22.23.4' }).ok, true)
  })

  it('pass: later Node 22.x satisfies the range', () => {
    assert.equal(nodeVersionSatisfiesEngines('22.24.0'), true)
    assert.equal(checkNode({ version: 'v22.30.1' }).ok, true)
  })

  it('pass: Node 24.22.1 and newer satisfy >=24.22.1', () => {
    assert.equal(nodeVersionSatisfiesEngines('24.22.1'), true)
    assert.equal(checkNode({ version: 'v24.22.1' }).ok, true)
    assert.equal(checkNode({ version: 'v24.23.0' }).ok, true)
    assert.equal(checkNode({ version: 'v25.0.0' }).ok, true)
  })

  it('fail: Node too old (below 22.23.4)', () => {
    assert.equal(nodeVersionSatisfiesEngines('v20.19.0'), false)
    assert.equal(nodeVersionSatisfiesEngines('22.23.3'), false)
    const row = checkNode({ version: 'v22.23.3' })
    assert.equal(row.ok, false)
    assert.match(row.detail, /22\.23\.3/)
  })

  it('fail: Node 23 is outside the engines range', () => {
    assert.equal(nodeVersionSatisfiesEngines('v23.0.0'), false)
    assert.equal(nodeVersionSatisfiesEngines('23.11.0'), false)
    const row = checkNode({ version: 'v23.11.0' })
    assert.equal(row.ok, false)
    assert.match(row.detail, /23\.11\.0/)
  })

  it('fail: Node 24 below 24.22.1', () => {
    assert.equal(nodeVersionSatisfiesEngines('24.22.0'), false)
    assert.equal(checkNode({ version: 'v24.0.0' }).ok, false)
  })

  it('CI Node 22 does not cap the installer range (24 still allowed)', () => {
    assert.equal(nodeVersionSatisfiesEngines('22.23.4'), true)
    assert.equal(nodeVersionSatisfiesEngines('24.22.1'), true)
  })
})

describe('install-preflight postgres', () => {
  it('pass: PostgreSQL 16 and 17 on loopback', () => {
    assert.equal(
      checkPostgres({
        version: '16.4',
        acceptsConnection: true,
        listenAddresses: ['127.0.0.1'],
      }).ok,
      true,
    )
    assert.equal(
      checkPostgres({
        version: '17.2',
        acceptsConnection: true,
        listenAddresses: ['localhost'],
      }).ok,
      true,
    )
  })

  it('fail: PostgreSQL older than 16', () => {
    const row = checkPostgres({
      version: '15.8',
      acceptsConnection: true,
      listenAddresses: ['127.0.0.1'],
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /15\.8\.0/)
  })

  it('reads the host from a database URL', () => {
    assert.equal(
      databaseHost('postgresql://starforge:secret@10.0.0.5:5432/starforge'),
      '10.0.0.5',
    )
    assert.equal(databaseHost('postgresql://starforge@127.0.0.1/starforge'), '127.0.0.1')
  })

  it('pass: Postgres 16 on another machine skips the loopback bind check', () => {
    const row = checkPostgres({
      version: '16.4',
      acceptsConnection: true,
      listenAddresses: ['*'],
      host: '10.0.0.5',
    })
    assert.equal(row.ok, true)
    assert.match(row.detail, /10\.0\.0\.5/)
  })

  it('fail: public database bind', () => {
    const star = checkPostgres({
      version: '16.4',
      acceptsConnection: true,
      listenAddresses: ['*'],
    })
    assert.equal(star.ok, false)
    assert.match(star.detail, /listen_addresses/)

    const allInterfaces = checkPostgres({
      version: '16.4',
      acceptsConnection: true,
      listenAddresses: ['0.0.0.0'],
    })
    assert.equal(allInterfaces.ok, false)
  })

  it('fail: connection refused', () => {
    const row = checkPostgres({
      version: '16.4',
      acceptsConnection: false,
      listenAddresses: ['127.0.0.1'],
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /did not accept/)
  })
})

describe('install-preflight redis', () => {
  it('pass: Redis 7+ with PONG on loopback', () => {
    assert.equal(
      checkRedis({
        version: '7.0.0',
        ping: 'PONG',
        bindAddresses: ['127.0.0.1'],
      }).ok,
      true,
    )
    assert.equal(
      checkRedis({
        version: '7.2.5',
        ping: 'PONG',
        bindAddresses: ['127.0.0.1', '::1'],
      }).ok,
      true,
    )
  })

  it('fail: Redis older than 7', () => {
    const row = checkRedis({
      version: '6.2.14',
      ping: 'PONG',
      bindAddresses: ['127.0.0.1'],
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /6\.2\.14/)
  })

  it('fail: public Redis bind', () => {
    const row = checkRedis({
      version: '7.2.5',
      ping: 'PONG',
      bindAddresses: ['0.0.0.0'],
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /bind/)
  })

  it('fail: ping is not PONG', () => {
    const row = checkRedis({
      version: '7.2.5',
      ping: 'NOAUTH Authentication required.',
      bindAddresses: ['127.0.0.1'],
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /PONG/)
  })
})

describe('install-preflight nginx', () => {
  it('pass: nginx 1.18+ running with service up', () => {
    assert.equal(
      checkNginx({
        version: '1.18.0',
        binaryRuns: true,
        serviceUp: true,
      }).ok,
      true,
    )
    assert.equal(
      checkNginx({
        version: '1.24.0',
        binaryRuns: true,
        serviceUp: true,
      }).ok,
      true,
    )
  })

  it('fail: nginx older than 1.18', () => {
    const row = checkNginx({
      version: '1.14.2',
      binaryRuns: true,
      serviceUp: true,
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /1\.14\.2/)
  })

  it('fail: nginx service not up', () => {
    const row = checkNginx({
      version: '1.24.0',
      binaryRuns: true,
      serviceUp: false,
    })
    assert.equal(row.ok, false)
    assert.match(row.detail, /service is not up/)
  })
})

describe('install-preflight ram', () => {
  it('pass: free RAM at least 2 GiB', () => {
    assert.equal(checkRam({ freeBytes: MIN_FREE_RAM_BYTES }).ok, true)
    assert.equal(checkRam({ freeBytes: MIN_FREE_RAM_BYTES + 1 }).ok, true)
  })

  it('fail: free RAM under 2 GiB', () => {
    const row = checkRam({ freeBytes: MIN_FREE_RAM_BYTES - 1 })
    assert.equal(row.ok, false)
    assert.match(row.detail, /under 2 GiB/)
    assert.match(row.detail, /2048/)
  })
})

describe('install-preflight bind helper', () => {
  it('loopback-only accepts 127.0.0.1 and localhost', () => {
    assert.equal(isLoopbackOnlyBind(['127.0.0.1']), true)
    assert.equal(isLoopbackOnlyBind(['localhost']), true)
    assert.equal(isLoopbackOnlyBind(['127.0.0.1', '::1']), true)
    assert.equal(isLoopbackOnlyBind(['127.0.0.1', '-::1']), true)
    assert.equal(isLoopbackOnlyBind(['127.0.0.1 -::1']), true)
  })

  it('loopback-only rejects a Redis bind that excludes every address', () => {
    assert.equal(isLoopbackOnlyBind(['-::1']), false)
  })

  it('loopback-only rejects public binds', () => {
    assert.equal(isLoopbackOnlyBind(['*']), false)
    assert.equal(isLoopbackOnlyBind(['0.0.0.0']), false)
    assert.equal(isLoopbackOnlyBind(['::']), false)
    assert.equal(isLoopbackOnlyBind(['192.168.1.10']), false)
  })
})

describe('install-preflight runPreflight', () => {
  it('pass: all rows succeed together', () => {
    const report = runPreflight(passingProbes())
    assert.equal(report.ok, true)
    assert.deepEqual(
      report.rows.map((row) => row.id),
      ['node', 'postgres', 'redis', 'nginx', 'ram'],
    )
    assert.equal(report.failures.length, 0)
  })

  it('fail: reports every failed row then overall not ok', () => {
    const report = runPreflight(
      passingProbes({
        node: { version: 'v23.0.0' },
        postgres: {
          version: '15.0',
          acceptsConnection: true,
          listenAddresses: ['*'],
        },
        redis: {
          version: '6.0.0',
          ping: 'PONG',
          bindAddresses: ['127.0.0.1'],
        },
        nginx: {
          version: '1.10.0',
          binaryRuns: true,
          serviceUp: true,
        },
        ram: { freeBytes: 1024 },
      }),
    )
    assert.equal(report.ok, false)
    assert.equal(report.failures.length, 5)
    assert.deepEqual(
      report.failures.map((row) => row.id).sort(),
      ['nginx', 'node', 'postgres', 'ram', 'redis'],
    )
  })
})
