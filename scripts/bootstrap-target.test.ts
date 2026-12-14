/**
 * bootstrap.sh target-directory guard (--check-target).
 * Skips when bash is not on PATH.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bootstrapSrc = path.join(repoRoot, 'bootstrap.sh')

function bashOnPath(): boolean {
  const probe =
    process.platform === 'win32'
      ? spawnSync('where.exe', ['bash'], { encoding: 'utf8' })
      : spawnSync('sh', ['-c', 'command -v bash'], { encoding: 'utf8' })
  return probe.status === 0 && Boolean((probe.stdout ?? '').trim())
}

function resolveBash(): string | null {
  if (!bashOnPath()) return null
  const candidates =
    process.platform === 'win32'
      ? ['C:\\Program Files\\Git\\bin\\bash.exe', 'bash']
      : ['bash']
  for (const cmd of candidates) {
    if (process.platform === 'win32' && cmd.includes('\\') && !existsSync(cmd)) {
      continue
    }
    const r = spawnSync(cmd, ['-c', 'echo ok'], { encoding: 'utf8' })
    if (r.status === 0 && (r.stdout ?? '').trim() === 'ok') return cmd
  }
  return null
}

function toBashPath(p: string): string {
  if (process.platform !== 'win32') return p
  const norm = path.resolve(p).replace(/\\/g, '/')
  const m = /^([A-Za-z]):\/(.*)$/.exec(norm)
  if (!m) return norm
  return `/${m[1]!.toLowerCase()}/${m[2]}`
}

const bash = resolveBash()
const describeBootstrap = bash ? describe : describe.skip

describeBootstrap('bootstrap.sh target guard', () => {
  const bashBin = bash!
  const tempRoots: string[] = []

  after(() => {
    for (const root of tempRoots) {
      try {
        rmSync(root, { recursive: true, force: true })
      } catch {
        // best-effort cleanup
      }
    }
  })

  function makeTempDir(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'sf-bootstrap-target-'))
    tempRoots.push(dir)
    return dir
  }

  function seedOnlyBootstrap(dir: string): void {
    copyFileSync(bootstrapSrc, path.join(dir, 'bootstrap.sh'))
  }

  function runCheckTarget(dir: string) {
    return spawnSync(bashBin, [toBashPath(bootstrapSrc), '--check-target', toBashPath(dir)], {
      encoding: 'utf8',
      env: { ...process.env },
    })
  }

  function runBootstrapInDir(dir: string, extraEnv: NodeJS.ProcessEnv = { NODE_ENV: 'test' }) {
    return spawnSync(bashBin, [toBashPath(path.join(dir, 'bootstrap.sh'))], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        STARFORGE_NPM_TOKEN_FILE: toBashPath(path.join(dir, 'missing-npm-token')),
        ...extraEnv,
      },
    })
  }

  it('pass: --check-target accepts a directory that contains only bootstrap.sh', () => {
    const dir = makeTempDir()
    seedOnlyBootstrap(dir)
    const result = runCheckTarget(dir)
    assert.equal(result.status, 0, `stderr=${result.stderr}\nstdout=${result.stdout}`)
    assert.doesNotMatch(result.stderr ?? '', /FAIL\s+target/)
  })

  it('pass: allowed directory without a token fails with the token error (guard ran first)', () => {
    const dir = makeTempDir()
    seedOnlyBootstrap(dir)
    const result = runBootstrapInDir(dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+token:/)
    assert.doesNotMatch(result.stderr ?? '', /FAIL\s+target/)
    assert.doesNotMatch(result.stderr ?? '', /FAIL\s+download/)
    const names = readdirSync(dir)
    assert.deepEqual(names.sort(), ['bootstrap.sh'])
  })

  it('fail: refuses a directory that also contains notes.txt and leaves bytes unchanged', () => {
    const dir = makeTempDir()
    seedOnlyBootstrap(dir)
    const notesPath = path.join(dir, 'notes.txt')
    const notesBytes = Buffer.from('keep-me-unchanged\n', 'utf8')
    writeFileSync(notesPath, notesBytes)
    const before = readFileSync(notesPath)
    const beforeNames = readdirSync(dir).sort()

    const result = runCheckTarget(dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
    assert.deepEqual(readFileSync(notesPath), before)
    assert.deepEqual(readFileSync(notesPath), notesBytes)
    assert.deepEqual(readdirSync(dir).sort(), beforeNames)
  })

  it('fail: refuses a directory with no bootstrap.sh', () => {
    const dir = makeTempDir()
    writeFileSync(path.join(dir, 'notes.txt'), 'x\n')
    const beforeNames = readdirSync(dir).sort()
    const beforeNotes = readFileSync(path.join(dir, 'notes.txt'))

    const result = runCheckTarget(dir)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
    assert.deepEqual(readdirSync(dir).sort(), beforeNames)
    assert.deepEqual(readFileSync(path.join(dir, 'notes.txt')), beforeNotes)
  })

  it('fail: refuses /', () => {
    const result = runCheckTarget('/')
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
  })

  it('fail: refuses /root', () => {
    const result = runCheckTarget('/root')
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
  })

  it('fail: refuses a path that is exactly a home directory', () => {
    const homeProbe = spawnSync(bashBin, ['-c', 'printf %s "$HOME"'], {
      encoding: 'utf8',
      env: { ...process.env },
    })
    assert.equal(homeProbe.status, 0)
    const home = (homeProbe.stdout ?? '').trim()
    assert.ok(home.length > 0, 'HOME must be set for this case')

    const markerDir = path.join(home, `.sf-bootstrap-target-marker-${process.pid}`)
    // Do not create files under HOME — only --check-target against HOME itself.
    assert.equal(existsSync(markerDir), false)

    const result = runCheckTarget(home)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
    assert.equal(existsSync(markerDir), false)
  })

  it('fail: refuses /home', () => {
    const result = runCheckTarget('/home')
    assert.notEqual(result.status, 0)
    assert.match(result.stderr ?? '', /FAIL\s+target/)
  })
})
