/**
 * Browser installer starter (B2–B4).
 *
 * Prints a one-time gate password, then listens on 127.0.0.1:3000.
 * Behind the gate, a valid form submit starts the same install planners as
 * install.sh (via createLiveInstallBrowserRunner) and returns a progress page.
 * The open page lists each step as it runs. Closes only when a later response
 * says finished so starforge.service can take port 3000.
 *
 * Usage (from bootstrap after unpack):
 *   node --experimental-strip-types scripts/install-browser.mts
 *   npx tsx scripts/install-browser.mts
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import path from 'node:path'

import {
  INSTALL_BROWSER_BIND_HOST,
  INSTALL_BROWSER_BIND_PORT,
  createInstallBrowserGate,
  generateInstallGatePassword,
  handleInstallBrowserRequest,
  type InstallBrowserHttpRequest,
} from './lib/install-browser.mts'
import { createLiveInstallBrowserRunner, redactInstallProgressText } from './lib/install-browser-run.mts'

function releaseInstallerPort(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve()
      return
    }
    server.closeAllConnections()
    server.close((err) => (err ? reject(err) : resolve()))
  })
}

function listenInstaller(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.listen(INSTALL_BROWSER_BIND_PORT, INSTALL_BROWSER_BIND_HOST, () => resolve())
  })
}

function rootDirFromArgv(argv: string[]): string {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--root') {
      return path.resolve(argv[i + 1] ?? process.cwd())
    }
    if (arg.startsWith('--root=')) {
      return path.resolve(arg.slice('--root='.length) || process.cwd())
    }
  }
  return path.resolve(process.cwd())
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    })
    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', reject)
  })
}

function toNodeHeaders(
  headers: InstallBrowserHttpRequest['headers'],
): Record<string, string | string[] | undefined> {
  return { ...headers }
}

async function main(): Promise<void> {
  const rootDir = rootDirFromArgv(process.argv.slice(2))
  const gatePassword = generateInstallGatePassword()
  const gate = createInstallBrowserGate({ rootDir, gatePassword })
  // Password is printed once on stdout. It is not written to disk, env files, or argv.
  console.log(gatePassword)

  let finishTimer: ReturnType<typeof setTimeout> | null = null
  // Assigned once after runInstall is built; closures capture the binding.
  // eslint-disable-next-line prefer-const -- forward ref for createServer handler
  let server: Server
  const innerRun = createLiveInstallBrowserRunner({
    beforeServiceStart: () => releaseInstallerPort(server),
  })
  const runInstall = async (input: Parameters<typeof innerRun>[0]) => {
    try {
      const result = await innerRun(input)
      if (result.finished) {
        // The app owns port 3000 now. Leave the progress page; a refresh loads the site.
        setTimeout(() => process.exit(0), 300)
      } else if (!server.listening) {
        await listenInstaller(server)
      }
      return result
    } catch (error) {
      if (!server.listening) await listenInstaller(server)
      throw error
    }
  }
  server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const body =
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
          ? await readBody(req)
          : ''
      const request: InstallBrowserHttpRequest = {
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        headers: toNodeHeaders(req.headers as InstallBrowserHttpRequest['headers']),
        body,
      }
      const response = await handleInstallBrowserRequest(gate, request, { runInstall })
      for (const [key, value] of Object.entries(response.headers)) {
        res.setHeader(key, value)
      }
      res.statusCode = response.status
      res.end(response.body)

      // Leave the console on screen, then stop so starforge.service can take the port.
      if (response.installFinished && !finishTimer) {
        finishTimer = setTimeout(() => {
          server.close(() => {
            process.exit(0)
          })
        }, 20000)
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      res.statusCode = 500
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end(`install-browser error: ${redactInstallProgressText(detail, [])}`)
    }
  })

  server.listen(INSTALL_BROWSER_BIND_PORT, INSTALL_BROWSER_BIND_HOST, () => {
    console.log(
      `install-browser: listening on http://${INSTALL_BROWSER_BIND_HOST}:${INSTALL_BROWSER_BIND_PORT}`,
    )
  })
}

main().catch((error) => {
  console.error(`FAIL  install-browser: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
