/**
 * Host helper reply mapping and accept-before-spawn — no live install.sh or socket.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  HOST_ERROR_ANOTHER_UPDATE_RUNNING,
  HOST_ERROR_CORE_UPDATE_FAILED,
  HOST_ERROR_INSTALLER_MISSING,
  HOST_ERROR_MODULE_APPLY_FAILED,
  HOST_LOG_PATH,
  HOST_SOCKET_DIR_MODE,
  HOST_SOCKET_MODE,
  createHostCommandSession,
  formatHostFailure,
  hostFailureMessage,
  hostSocketReply,
  tailUpdateLog,
  type HostProgressWrite,
  type HostSocketReply,
} from './lib/starforge-host.mts'

describe('starforge-host socket modes', () => {
  it('pass: socket is group-writable; runtime dir is searchable by group', () => {
    assert.equal(HOST_SOCKET_MODE, 0o660)
    assert.equal(HOST_SOCKET_DIR_MODE, 0o750)
  })
})

describe('starforge-host fixed socket replies', () => {
  it('pass: success stays { ok: true, accepted: true }', () => {
    assert.deepEqual(hostSocketReply({ kind: 'ok' }), {
      ok: true,
      accepted: true,
    })
  })

  it('fail: missing installer is a fixed sentence without a path', () => {
    const reply = hostSocketReply({ kind: 'missing-installer' })
    assert.deepEqual(reply, { ok: false, error: HOST_ERROR_INSTALLER_MISSING })
    assert.equal(reply.ok, false)
    if (reply.ok) throw new Error('expected failure')
    assert.equal(reply.error, 'Installer is missing.')
    assert.equal(reply.error.includes('/'), false)
    assert.equal(reply.error.includes('install.sh'), false)
    assert.equal(reply.error.includes(HOST_LOG_PATH), false)
  })

  it('fail: non-zero core-update is exactly Core update failed.', () => {
    const reply = hostSocketReply({ kind: 'failed', command: 'core-update' })
    assert.deepEqual(reply, { ok: false, error: HOST_ERROR_CORE_UPDATE_FAILED })
    assert.equal(hostFailureMessage('core-update'), 'Core update failed.')
    assert.equal(reply.ok, false)
    if (reply.ok) throw new Error('expected failure')
    assert.equal(reply.error, 'Core update failed.')
    assert.equal(reply.error.includes('npm'), false)
    assert.equal(reply.error.includes('EACCES'), false)
    assert.equal(reply.error.includes(HOST_LOG_PATH), false)
  })

  it('fail: non-zero modules apply is exactly Module apply failed.', () => {
    const reply = hostSocketReply({ kind: 'failed', command: 'modules-apply' })
    assert.deepEqual(reply, { ok: false, error: HOST_ERROR_MODULE_APPLY_FAILED })
    assert.equal(hostFailureMessage('modules-apply'), 'Module apply failed.')
    assert.equal(reply.ok, false)
    if (reply.ok) throw new Error('expected failure')
    assert.equal(reply.error, 'Module apply failed.')
    assert.equal(reply.error.includes('stderr'), false)
    assert.equal(reply.error.includes('registry'), false)
  })
})

describe('starforge-host failure log', () => {
  it('pass: progress error keeps the summary and the log tail', () => {
    const tail = tailUpdateLog(
      [
        'npm notice token NODE_AUTH_TOKEN=ghp_secret',
        'src/next.config.ts(12,5): error TS2322: Type undefined is not assignable',
        'Failed to type check.',
      ].join('\n'),
    )
    assert.equal(tail.includes('ghp_'), false)
    assert.match(tail, /TS2322/)
    assert.match(tail, /Failed to type check/)
    const text = formatHostFailure(HOST_ERROR_CORE_UPDATE_FAILED, tail)
    assert.match(text, /^Core update failed\.\n/)
    assert.match(text, /TS2322/)
  })

  it('pass: a failed child writes the log into progress', () => {
    const session = createHostCommandSession({
      installShExists: () => true,
      readFailureLog: () => 'Failed to type check.\nnext.config.ts error TS2322',
    })
    const progress: HostProgressWrite[] = []
    session.handleLine(
      JSON.stringify({ cmd: 'core-update', actorId: 'admin-1' }),
      {
        writeProgress: (p) => {
          progress.push(p)
        },
        reply: () => undefined,
        spawn: (_args, onExit) => {
          onExit(1)
        },
      },
    )
    const failed = progress.find((p) => p.state === 'failed')
    assert.ok(failed && failed.state === 'failed')
    assert.match(failed.error, /Core update failed\./)
    assert.match(failed.error, /TS2322/)
  })
})

describe('starforge-host batch apply', () => {
  it('pass: batch ids are forwarded as one modules apply', () => {
    const session = createHostCommandSession({ installShExists: () => true })
    let args: string[] = []
    session.handleLine(
      JSON.stringify({
        cmd: 'modules-apply',
        action: 'batch',
        ids: ['product:events', 'product:profiles'],
        actorId: 'admin-1',
      }),
      {
        writeProgress: () => undefined,
        reply: () => undefined,
        spawn: (next) => {
          args = [...next]
        },
      },
    )
    assert.deepEqual(args, [
      'modules',
      'apply',
      'batch',
      'product:events',
      'product:profiles',
    ])
  })
})

describe('starforge-host accept before spawn', () => {
  it('pass: reply callback runs before spawn with accepted true', () => {
    const session = createHostCommandSession({
      installShExists: () => true,
    })
    const order: string[] = []
    let reply: HostSocketReply | null = null
    const progress: HostProgressWrite[] = []

    session.handleLine(
      JSON.stringify({
        cmd: 'core-update',
        actorId: 'admin-1',
      }),
      {
        writeProgress: (p) => {
          progress.push(p)
        },
        reply: (r) => {
          order.push('reply')
          reply = r
        },
        spawn: (_args, _onExit) => {
          order.push('spawn')
        },
      },
    )

    assert.deepEqual(order, ['reply', 'spawn'])
    assert.deepEqual(reply, { ok: true, accepted: true })
    assert.equal(progress[0]?.state, 'accepted')
    assert.equal(progress[0]?.target, 'core')
    assert.equal(progress[0]?.actorId, 'admin-1')
  })

  it('fail: second command while child runs does not spawn', () => {
    const session = createHostCommandSession({
      installShExists: () => true,
    })
    let spawnCount = 0

    session.handleLine(
      JSON.stringify({
        cmd: 'modules-apply',
        action: 'install',
        id: 'product:events',
        actorId: 'admin-1',
      }),
      {
        writeProgress: () => undefined,
        reply: () => undefined,
        spawn: (_args, _onExit) => {
          spawnCount += 1
          // Leave the child running — do not call onExit.
        },
      },
    )
    assert.equal(spawnCount, 1)
    assert.equal(session.isChildRunning(), true)

    const seen: { reply: HostSocketReply | null } = { reply: null }
    session.handleLine(
      JSON.stringify({
        cmd: 'core-update',
        actorId: 'admin-2',
      }),
      {
        writeProgress: () => {
          throw new Error('must not write progress while busy')
        },
        reply: (r) => {
          seen.reply = r
        },
        spawn: () => {
          spawnCount += 1
        },
      },
    )

    assert.equal(spawnCount, 1)
    const secondReply = seen.reply
    if (!secondReply || secondReply.ok) throw new Error('expected refusal')
    assert.match(secondReply.error, /another update is running/i)
    assert.equal(secondReply.error, HOST_ERROR_ANOTHER_UPDATE_RUNNING)
  })
})
