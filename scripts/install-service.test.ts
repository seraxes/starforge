/**
 * Installer service step unit tests (I4).
 * Injected plans/values — no live systemd, nginx, or health HTTP.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import path from 'node:path'

import {
  MIN_SIGNING_SECRET_LENGTH,
  formatEnvFile,
  type StarforgeEnvValues,
} from './lib/install-core.mts'
import {
  CLIENT_MAX_BODY_SIZE,
  LOCAL_HEALTH_URL,
  STARFORGE_SERVICE_USER,
  appSystemdReadWritePaths,
  assertAbsoluteNodePath,
  assertAppSystemdUnitHardening,
  assertDoesNotSetSecureCookiesZero,
  assertNginxProxyHeaders,
  buildHostSystemdUnit,
  buildNginxSite,
  buildSystemdUnit,
  evaluateInstallFinished,
  probeUntilOk,
  healthBodyIsOk,
  nginxConfigHasClientMaxBodySize,
  nginxUnavailablePageIsOutsideAppTree,
  NGINX_UNAVAILABLE_PAGE_PATH,
  planHealthCheckSequence,
  planHttpsNginxWrite,
  planNginxCertsForInstall,
  planSecondServiceRun,
  resolveTlsPathsFromNginxConfig,
  systemdUnitUsesAbsoluteNode,
  systemdUnitUsesNpmStart,
} from './lib/install-service.mts'

const ABS_NODE = path.sep === '\\' ? 'C:\\Program Files\\nodejs\\node.exe' : '/usr/bin/node'
const ABS_INSTALL =
  path.sep === '\\' ? 'C:\\var\\www\\starforge' : '/var/www/starforge'

function validEnvValues(overrides: Partial<StarforgeEnvValues> = {}): StarforgeEnvValues {
  return {
    DATABASE_URL: 'postgresql://starforge:starforge@127.0.0.1:5432/starforge',
    REDIS_URL: 'redis://127.0.0.1:6379',
    PAYLOAD_SECRET: 'a'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-payload',
    BETTER_AUTH_SECRET: 'b'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-better',
    SF_PAY_CREDENTIALS_KEY: 'c'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-paycred',
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'd'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-actions',
    BETTER_AUTH_URL: 'https://example.com',
    NEXT_PUBLIC_APP_URL: 'https://example.com',
    STARFORGE_TRUSTED_PROXY_HOPS: '1',
    STARFORGE_ADMIN_EMAILS: 'owner@example.com',
    STARFORGE_DEVELOPER_ADMIN_EMAILS: 'owner@example.com',
    ...overrides,
  }
}

describe('install-service systemd unit uses absolute Node path', () => {
  it('pass: ExecStart uses the absolute Node binary and next start (not npm)', () => {
    const planned = buildSystemdUnit({
      nodePath: ABS_NODE,
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    assert.equal(planned.plan.user, STARFORGE_SERVICE_USER)
    assert.equal(planned.plan.nodeEnv, 'production')
    assert.equal(planned.plan.restart, 'on-failure')
    assert.equal(planned.plan.usesNpmRunStart, false)
    assert.equal(planned.plan.listenHost, '127.0.0.1')
    assert.equal(planned.plan.listenPort, 3000)
    assert.equal(planned.plan.workingDirectory, ABS_INSTALL)
    assert.ok(planned.plan.unitText.includes(`User=${STARFORGE_SERVICE_USER}`))
    assert.ok(planned.plan.unitText.includes('Environment=NODE_ENV=production'))
    assert.ok(
      planned.plan.unitText.includes(`EnvironmentFile=${path.join(ABS_INSTALL, '.env')}`),
    )
    assert.ok(
      planned.plan.unitText.includes(
        `Environment=STARFORGE_ENV_FILE=${path.join(ABS_INSTALL, '.env')}`,
      ),
    )
    assert.equal(planned.plan.unitText.includes('/etc/starforge/starforge.env'), false)
    assert.ok(
      planned.plan.unitText.includes(
        `ExecStartPre=+${ABS_NODE} ${path.join(ABS_INSTALL, 'scripts', 'env-file-guard.mts')}`,
      ),
    )
    assert.ok(planned.plan.unitText.includes('Restart=on-failure'))
    assert.ok(planned.plan.unitText.includes('-H 127.0.0.1'))
    assert.ok(planned.plan.unitText.includes('-p 3000'))
    assert.ok(planned.plan.unitText.includes('NoNewPrivileges=yes'))
    assert.ok(planned.plan.unitText.includes('ProtectSystem=strict'))
    assert.ok(planned.plan.unitText.includes('ProtectHome=yes'))
    assert.ok(planned.plan.unitText.includes('PrivateTmp=yes'))
    assert.ok(planned.plan.unitText.includes('OOMScoreAdjust=-500'))
    assert.equal(planned.plan.unitText.includes('MemoryMax='), false)
    assert.equal(planned.plan.unitText.includes('MemoryHigh='), false)
    for (const rwPath of appSystemdReadWritePaths(ABS_INSTALL)) {
      assert.ok(
        planned.plan.unitText.includes(rwPath),
        `expected ReadWritePaths to include ${rwPath}`,
      )
    }
    assert.equal(assertAppSystemdUnitHardening(planned.plan.unitText, ABS_INSTALL).ok, true)
    assert.equal(systemdUnitUsesNpmStart(planned.plan.unitText), false)
    assert.equal(systemdUnitUsesAbsoluteNode(planned.plan.unitText, ABS_NODE), true)
    assert.ok(planned.plan.execStart.startsWith(ABS_NODE))
    assert.ok(!/\bnpm\s+run\s+start\b/i.test(planned.plan.execStart))
    assert.ok(!/\bnpm\s+run\s+start\b/i.test(planned.plan.unitText))
  })

  it('fail: relative Node path is refused', () => {
    assert.equal(assertAbsoluteNodePath('node').ok, false)
    assert.equal(assertAbsoluteNodePath('./node').ok, false)
    const planned = buildSystemdUnit({
      nodePath: 'node',
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, false)
    assert.match(planned.detail, /absolute/i)
  })

  it('fail: unit that omits NoNewPrivileges=yes is refused by the app-unit checker', () => {
    const withoutHardening = [
      '[Service]',
      `User=${STARFORGE_SERVICE_USER}`,
      `WorkingDirectory=${ABS_INSTALL}`,
      'ProtectSystem=strict',
      'ProtectHome=yes',
      'PrivateTmp=yes',
      `ReadWritePaths=${appSystemdReadWritePaths(ABS_INSTALL).join(' ')}`,
      `ExecStart=${ABS_NODE} ${path.join(ABS_INSTALL, 'node_modules', 'next', 'dist', 'bin', 'next')} start`,
      'Restart=on-failure',
    ].join('\n')
    const check = assertAppSystemdUnitHardening(withoutHardening, ABS_INSTALL)
    assert.equal(check.ok, false)
    assert.match(check.detail, /NoNewPrivileges/)
  })

  it('fail: unit that omits OOMScoreAdjust=-500 is refused by the app-unit checker', () => {
    const withoutOom = [
      '[Service]',
      `User=${STARFORGE_SERVICE_USER}`,
      `WorkingDirectory=${ABS_INSTALL}`,
      'NoNewPrivileges=yes',
      'ProtectSystem=strict',
      'ProtectHome=yes',
      'PrivateTmp=yes',
      `ReadWritePaths=${appSystemdReadWritePaths(ABS_INSTALL).join(' ')}`,
      `ExecStart=${ABS_NODE} ${path.join(ABS_INSTALL, 'node_modules', 'next', 'dist', 'bin', 'next')} start`,
      'Restart=on-failure',
    ].join('\n')
    const check = assertAppSystemdUnitHardening(withoutOom, ABS_INSTALL)
    assert.equal(check.ok, false)
    assert.match(check.detail, /OOMScoreAdjust=-500/)
  })
})

describe('install-service host systemd unit runs as root', () => {
  it('pass: host unit uses absolute Node, User=root, and hardening flags', () => {
    const planned = buildHostSystemdUnit({
      nodePath: ABS_NODE,
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    assert.equal(planned.plan.user, 'root')
    assert.equal(planned.plan.usesNpmRunStart, false)
    assert.equal(planned.plan.workingDirectory, ABS_INSTALL)
    assert.equal(planned.plan.runtimeDirectory, 'starforge')
    assert.ok(planned.plan.unitText.includes('User=root'))
    assert.ok(planned.plan.unitText.includes('Group=starforge'))
    assert.equal(planned.plan.unitText.includes('Group=root'), false)
    assert.ok(planned.plan.unitText.includes('NoNewPrivileges=yes'))
    assert.ok(planned.plan.unitText.includes('ProtectSystem=strict'))
    assert.ok(planned.plan.unitText.includes('PrivateTmp=yes'))
    assert.ok(planned.plan.unitText.includes('UMask=0022'))
    assert.equal(planned.plan.unitText.includes('UMask=0117'), false)
    assert.ok(planned.plan.unitText.includes(`ReadWritePaths=${ABS_INSTALL}`))
    assert.ok(planned.plan.unitText.includes('RuntimeDirectory=starforge'))
    assert.ok(planned.plan.execStart.startsWith(ABS_NODE))
    assert.ok(planned.plan.execStart.includes('starforge-host.mts'))
    assert.equal(systemdUnitUsesNpmStart(planned.plan.unitText), false)
    assert.equal(systemdUnitUsesAbsoluteNode(planned.plan.unitText, ABS_NODE), true)
    assert.ok(!/\bnpm\s+run\s+start\b/i.test(planned.plan.unitText))
  })

  it('fail: relative Node path is refused for the host unit', () => {
    const planned = buildHostSystemdUnit({
      nodePath: 'node',
      installDir: ABS_INSTALL,
    })
    assert.equal(planned.ok, false)
    assert.match(planned.detail, /absolute/i)
  })
})

describe('install-service nginx proxy settings and 12m body size', () => {
  it('pass: site proxies to 127.0.0.1:3000 with required headers and 12m body size', () => {
    const planned = buildNginxSite({
      serverName: 'example.com',
      certPath: '/etc/letsencrypt/live/example.com/fullchain.pem',
      keyPath: '/etc/letsencrypt/live/example.com/privkey.pem',
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    assert.equal(planned.plan.upstream, 'http://127.0.0.1:3000')
    assert.equal(planned.plan.clientMaxBodySize, CLIENT_MAX_BODY_SIZE)
    assert.deepEqual(
      [...planned.plan.proxyHeaders],
      ['Host', 'X-Real-IP', 'X-Forwarded-For', 'X-Forwarded-Proto', 'X-Forwarded-Host', 'X-Forwarded-Port'],
    )
    assert.equal(assertNginxProxyHeaders(planned.plan.configText).ok, true)
    assert.equal(nginxConfigHasClientMaxBodySize(planned.plan.configText, '12m'), true)
    assert.ok(planned.plan.configText.includes('proxy_pass http://127.0.0.1:3000'))
    assert.ok(planned.plan.configText.includes('proxy_set_header X-Real-IP'))
    assert.ok(planned.plan.configText.includes('client_max_body_size 12m'))
    assert.match(planned.plan.configText, /error_page 502 =502 \/starforge-unavailable\.html;/)
    assert.match(planned.plan.configText, /error_page 503 =503 \/starforge-unavailable\.html;/)
    assert.match(planned.plan.configText, /internal;/)
    assert.ok(planned.plan.configText.includes(`alias ${NGINX_UNAVAILABLE_PAGE_PATH};`))
    assert.equal(/proxy_intercept_errors\s+on/.test(planned.plan.configText), false)
    assert.equal(planned.plan.unavailablePagePath, NGINX_UNAVAILABLE_PAGE_PATH)
    assert.match(planned.plan.unavailablePageHtml, /starforge-unavailable/)
    assert.equal(
      nginxUnavailablePageIsOutsideAppTree(planned.plan.unavailablePagePath, '/var/www/starforge'),
      true,
    )
    assert.equal(
      nginxUnavailablePageIsOutsideAppTree(
        '/var/www/starforge/public/unavailable.html',
        '/var/www/starforge',
      ),
      false,
    )
  })

  it('fail: config missing X-Real-IP is refused by header assert', () => {
    const bad = 'proxy_set_header Host $host;\nproxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;'
    const check = assertNginxProxyHeaders(bad)
    assert.equal(check.ok, false)
    assert.match(check.detail, /X-Real-IP/)
  })
})

const LIVE_NGINX_CONFIG = `
# configuration file /etc/nginx/sites-enabled/forge:
# server {
#   server_name forge.example.com;
#   ssl_certificate /wrong/commented.pem;
#   ssl_certificate_key /wrong/commented.key;
# }

server {
  listen 80;
  server_name forge.example.com;
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl;
  server_name other.example.com;
  ssl_certificate /etc/letsencrypt/live/other.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/other.example.com/privkey.pem;
}

server {
  listen 443 ssl http2;
  server_name Forge.Example.com www.forge.example.com;
  ssl_certificate "/etc/letsencrypt/live/forge.example.com/fullchain.pem";
  ssl_certificate_key '/etc/letsencrypt/live/forge.example.com/privkey.pem';
  location / {
    proxy_pass http://127.0.0.1:3000;
  }
}
`

describe('install-service resolves TLS paths from the existing nginx site', () => {
  it('pass: the hostname server block supplies the cert paths', () => {
    const resolved = resolveTlsPathsFromNginxConfig(LIVE_NGINX_CONFIG, 'forge.example.com')
    assert.equal(resolved.ok, true)
    assert.equal(resolved.finished, undefined)
    assert.equal(
      resolved.certPath,
      '/etc/letsencrypt/live/forge.example.com/fullchain.pem',
    )
    assert.equal(
      resolved.keyPath,
      '/etc/letsencrypt/live/forge.example.com/privkey.pem',
    )

    const mixedCase = resolveTlsPathsFromNginxConfig(LIVE_NGINX_CONFIG, 'Forge.Example.com')
    assert.equal(mixedCase.ok, true)
    assert.equal(mixedCase.certPath, resolved.certPath)
    assert.equal(mixedCase.keyPath, resolved.keyPath)

    const site = buildNginxSite({
      serverName: 'forge.example.com',
      certPath: resolved.certPath ?? '',
      keyPath: resolved.keyPath ?? '',
    })
    assert.equal(site.ok, true)
    assert.match(
      site.plan?.configText ?? '',
      /ssl_certificate \/etc\/letsencrypt\/live\/forge\.example\.com\/fullchain\.pem;/,
    )
    assert.match(
      site.plan?.configText ?? '',
      /ssl_certificate_key \/etc\/letsencrypt\/live\/forge\.example\.com\/privkey\.pem;/,
    )
    assert.match(site.plan?.configText ?? '', /proxy_pass http:\/\/127\.0\.0\.1:3000/)
    assert.equal(nginxConfigHasClientMaxBodySize(site.plan?.configText ?? '', '12m'), true)
    assert.equal(assertNginxProxyHeaders(site.plan?.configText ?? '').ok, true)
  })

  it('fail: hostname absent or missing cert files leave the install unfinished', () => {
    const absent = resolveTlsPathsFromNginxConfig(LIVE_NGINX_CONFIG, 'missing.example.com')
    assert.equal(absent.ok, false)
    assert.equal(absent.finished, false)
    assert.equal(absent.certPath, undefined)
    assert.match(absent.detail, /domain is not set up/i)
    assert.match(absent.detail, /not finished/i)

    const absentPlan = planNginxCertsForInstall({
      resolved: absent,
      pathExists: () => true,
    })
    assert.equal(absentPlan.ok, false)
    assert.equal(absentPlan.action, 'stop')
    assert.equal(absentPlan.finished, false)
    assert.match(absentPlan.detail, /domain is not set up/i)

    const resolved = resolveTlsPathsFromNginxConfig(LIVE_NGINX_CONFIG, 'forge.example.com')
    assert.equal(resolved.ok, true)
    const missingFiles = planNginxCertsForInstall({
      resolved,
      pathExists: () => false,
    })
    assert.equal(missingFiles.ok, false)
    assert.equal(missingFiles.action, 'stop')
    assert.equal(missingFiles.finished, false)
    assert.match(missingFiles.detail, /domain is not set up/i)
    assert.match(missingFiles.detail, /not finished/i)
  })
})

describe('install-service refuses HTTPS site without certificate files', () => {
  it('pass: both files present → write', () => {
    const planned = planHttpsNginxWrite({
      certPath: '/etc/ssl/certs/starforge.pem',
      keyPath: '/etc/ssl/private/starforge.key',
      certExists: true,
      keyExists: true,
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.action, 'write')
  })

  it('fail: missing cert or key stops unfinished and lists what is missing', () => {
    const missingCert = planHttpsNginxWrite({
      certPath: '/missing/fullchain.pem',
      keyPath: '/present/privkey.pem',
      certExists: false,
      keyExists: true,
    })
    assert.equal(missingCert.ok, false)
    assert.equal(missingCert.action, 'stop')
    assert.ok(missingCert.missing?.includes('/missing/fullchain.pem'))
    assert.match(missingCert.detail, /not finished/i)

    const missingBoth = planHttpsNginxWrite({
      certPath: '/a/fullchain.pem',
      keyPath: '/b/privkey.pem',
      certExists: false,
      keyExists: false,
    })
    assert.equal(missingBoth.ok, false)
    assert.equal(missingBoth.missing?.length, 2)
    assert.match(missingBoth.detail, /missing/i)
  })
})

describe('probeUntilOk', () => {
  it('pass: a later success stops the retries', async () => {
    const gaps: number[] = []
    let calls = 0
    const ok = await probeUntilOk(
      async () => {
        calls += 1
        return calls === 3
      },
      {
        tries: 5,
        gapMs: 10,
        sleep: async (ms) => {
          gaps.push(ms)
        },
      },
    )
    assert.equal(ok, true)
    assert.equal(calls, 3)
    assert.deepEqual(gaps, [10, 10])
  })

  it('fail: every probe false returns false after the gaps', async () => {
    let calls = 0
    let gaps = 0
    const ok = await probeUntilOk(
      async () => {
        calls += 1
        return false
      },
      {
        tries: 3,
        gapMs: 5,
        sleep: async () => {
          gaps += 1
        },
      },
    )
    assert.equal(ok, false)
    assert.equal(calls, 3)
    assert.equal(gaps, 2)
  })
})

describe('install-service local health before public URL', () => {
  it('pass: sequence orders local then public; finished only when both ok', () => {
    const seq = planHealthCheckSequence('https://example.com')
    assert.equal(seq.ok, true)
    assert.deepEqual(seq.plan?.ordered, ['local', 'public'])
    assert.equal(seq.plan?.localUrl, LOCAL_HEALTH_URL)
    assert.equal(seq.plan?.publicUrl, 'https://example.com/api/health')
    assert.equal(seq.plan?.finishedOnlyIfPublicOk, true)

    assert.equal(healthBodyIsOk('{"ok":true,"service":"starforge-core"}'), true)
    assert.equal(healthBodyIsOk('{"ok":false}'), false)

    const both = evaluateInstallFinished({ localOk: true, publicOk: true })
    assert.equal(both.finished, true)
    assert.equal(both.checkedPublic, true)
  })

  it('fail: local failure skips finishing via public; public failure leaves install unfinished', () => {
    const localFail = evaluateInstallFinished({ localOk: false, publicOk: true })
    assert.equal(localFail.finished, false)
    assert.equal(localFail.checkedPublic, false)
    assert.match(localFail.detail, /Local/i)

    const publicFail = evaluateInstallFinished({ localOk: true, publicOk: false })
    assert.equal(publicFail.finished, false)
    assert.equal(publicFail.checkedPublic, true)
    assert.match(publicFail.detail, /not finished/i)

    const badUrl = planHealthCheckSequence('http://example.com')
    assert.equal(badUrl.ok, false)
  })
})

describe('install-service second run does not replace the three secrets', () => {
  it('pass: second run keeps prior secrets and does not set STARFORGE_SECURE_COOKIES=0', () => {
    const first = validEnvValues({
      PAYLOAD_SECRET: 'first-payload-secret-value-32chars!!',
      BETTER_AUTH_SECRET: 'first-better-auth-secret-32chars!!!',
      SF_PAY_CREDENTIALS_KEY: 'first-pay-credentials-key-32chars!!!!',
    })
    const existingBody = formatEnvFile(first)
    const next = validEnvValues({
      PAYLOAD_SECRET: 'second-payload-secret-value-32chars!',
      BETTER_AUTH_SECRET: 'second-better-auth-secret-32chars!!',
      SF_PAY_CREDENTIALS_KEY: 'second-pay-credentials-key-32chars!!!',
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'e'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-replaced',
    })

    const second = planSecondServiceRun({
      envFileExists: true,
      existingContents: existingBody,
      nextValues: next,
    })
    assert.equal(second.replacesSecrets, false)
    assert.equal(second.setsSecureCookiesZero, false)
    assert.equal(second.continuesAfterCertsExist, true)
    assert.equal(second.envAction, 'skip')
    assert.equal(second.keptSecrets?.payloadSecret, first.PAYLOAD_SECRET)
    assert.equal(second.keptSecrets?.betterAuthSecret, first.BETTER_AUTH_SECRET)
    assert.equal(second.keptSecrets?.payCredentialsKey, first.SF_PAY_CREDENTIALS_KEY)
    assert.equal(
      second.keptSecrets?.serverActionsEncryptionKey,
      first.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    )
    assert.notEqual(second.keptSecrets?.payloadSecret, next.PAYLOAD_SECRET)
    assert.notEqual(
      second.keptSecrets?.serverActionsEncryptionKey,
      next.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    )

    assert.equal(assertDoesNotSetSecureCookiesZero(existingBody).ok, true)
    assert.equal(
      assertDoesNotSetSecureCookiesZero(`${existingBody}\nSTARFORGE_SECURE_COOKIES=0\n`).ok,
      false,
    )
  })
})
