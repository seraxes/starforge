/**
 * Installer configure step unit tests (I3).
 * Injected plans/values — no live registry, migrate, build, or signup.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { DEFAULT_PACK_MODULE_IDS } from './lib/pack-core-package.mts'
import {
  CONSENT_MODULE_ID,
  CONSENT_PACKAGE_NAME,
  INSTALLER_OPTIONAL_MODULE_IDS,
  MIN_OWNER_PASSWORD_LENGTH,
  OPTIONAL_MODULE_REGISTRY_PACKAGES,
  assertDefaultPackLocked,
  assertOwnerPassword,
  buildAllowlistForSelection,
  optionalCatalogCoversOmittedPackages,
  parseInstallConfigureArgs,
  planBuildStep,
  planEnvExportForNpmSteps,
  planBaseStarterStep,
  planMigrateStep,
  planOwnerSignup,
  planOwnerSignupProcessEnv,
  planRegistryModuleSync,
  planSecondConfigureRun,
  planWizardSelection,
  registryPackageUsesFileSource,
  uniqSortedIds,
} from './lib/install-configure.mts'

const SAMPLE_ENV = `
DATABASE_URL=postgresql://starforge:starforge@127.0.0.1:5432/starforge
REDIS_URL=redis://127.0.0.1:6379
PAYLOAD_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-payload
BETTER_AUTH_SECRET=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-better
SF_PAY_CREDENTIALS_KEY=cccccccccccccccccccccccccccccccc-paycred
BETTER_AUTH_URL=https://example.com
NEXT_PUBLIC_APP_URL=https://example.com
STARFORGE_TRUSTED_PROXY_HOPS=1
STARFORGE_ADMIN_EMAILS=owner@example.com
STARFORGE_DEVELOPER_ADMIN_EMAILS=owner@example.com
`

describe('install-configure wizard refuses to drop the default pack', () => {
  it('pass: default pack stays selected when only optional ids are toggled', () => {
    const planned = planWizardSelection({
      optionalSelected: ['product:audit', 'notice-bar'],
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.selected)
    for (const id of DEFAULT_PACK_MODULE_IDS) {
      assert.ok(planned.selected.includes(id), id)
    }
    assert.ok(planned.selected.includes('product:audit'))
    assert.ok(planned.selected.includes('notice-bar'))
    assert.ok(planned.selected.includes(CONSENT_MODULE_ID))
  })

  it('fail: attempting to drop Consent / Media / Forms is refused', () => {
    const dropped = planWizardSelection({
      optionalSelected: ['product:audit'],
      attemptedDropDefault: [
        CONSENT_MODULE_ID,
        'product:media',
        'product:forms',
        'product:pages',
        'product:email-manager',
        'product:rich-editor',
      ],
    })
    assert.equal(dropped.ok, false)
    assert.match(dropped.detail, /cannot be turned off/)
    assert.ok((dropped.droppedDefault?.length ?? 0) >= 1)
  })

  it('fail: assertDefaultPackLocked catches a selection missing the default pack', () => {
    const selected = uniqSortedIds(['product:audit', 'notice-bar'])
    const lock = assertDefaultPackLocked(selected)
    assert.equal(lock.ok, false)
    assert.match(lock.detail, /cannot be turned off/)
    assert.ok(lock.missing?.includes(CONSENT_MODULE_ID))
    assert.ok(lock.missing?.includes('product:media'))
  })

  it('fail: unknown optional ids are refused', () => {
    const bad = planWizardSelection({ optionalSelected: ['product:not-a-real-pack'] })
    assert.equal(bad.ok, false)
    assert.match(bad.detail, /Unknown optional/)
  })
})

describe('install-configure optional module omitted when off', () => {
  it('pass: off optional packs are not scheduled for registry download', () => {
    const selected = planWizardSelection({
      optionalSelected: ['product:audit'],
    })
    assert.equal(selected.ok, true)
    const sync = planRegistryModuleSync({ selectedIds: selected.selected! })
    assert.equal(sync.ok, true)
    assert.equal(sync.plan?.moduleSource, 'registry')

    const downloadNames = new Set(sync.plan!.toDownload.map((r) => r.name))
    assert.ok(downloadNames.has('@seraxes/module-audit'))
    assert.ok(!downloadNames.has('@seraxes/module-social'))
    assert.ok(!downloadNames.has(CONSENT_PACKAGE_NAME))

    const omitted = sync.plan!.omitted
    assert.ok(omitted.some((r) => r.id === 'product:social'))
    assert.ok(omitted.some((r) => r.name === '@seraxes/module-events'))
    assert.ok(!omitted.some((r) => r.id === 'product:audit'))
  })

  it('pass: Consent stays file: and is never downloaded', () => {
    const selected = planWizardSelection({ optionalSelected: [] })
    const sync = planRegistryModuleSync({ selectedIds: selected.selected! })
    assert.equal(sync.ok, true)
    assert.ok(
      sync.plan!.keepFile.some(
        (r) => r.id === CONSENT_MODULE_ID && r.name === CONSENT_PACKAGE_NAME,
      ),
    )
    assert.equal(
      sync.plan!.toDownload.some(
        (r) => r.id === CONSENT_MODULE_ID || r.name === CONSENT_PACKAGE_NAME,
      ),
      false,
    )
    assert.equal(registryPackageUsesFileSource(CONSENT_MODULE_ID, CONSENT_PACKAGE_NAME), true)
    assert.equal(registryPackageUsesFileSource('product:audit', '@seraxes/module-audit'), false)
  })

  it('pass: optional catalog covers omitted packages and excludes Consent', () => {
    assert.equal(optionalCatalogCoversOmittedPackages().ok, true)
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        OPTIONAL_MODULE_REGISTRY_PACKAGES,
        CONSENT_MODULE_ID,
      ),
      false,
    )
    assert.equal(INSTALLER_OPTIONAL_MODULE_IDS.includes(CONSENT_MODULE_ID as never), false)
  })
})

describe('install-configure migrate and build see the env file', () => {
  it('pass: exported env exposes DATABASE_URL and NEXT_PUBLIC_APP_URL', () => {
    const exported = planEnvExportForNpmSteps({
      envFileContents: SAMPLE_ENV,
      processEnv: { NODE_ENV: 'test', PATH: '/usr/bin', STARFORGE_SEEDING: '1' },
      npmAuthToken: 'ghp_from_auth_file_not_env',
    })
    assert.equal(exported.ok, true)
    assert.equal(exported.plan?.seesDatabaseUrl, true)
    assert.equal(exported.plan?.seesNextPublicAppUrl, true)
    assert.equal(exported.plan?.seesRedisUrl, true)
    assert.equal(exported.plan?.env.DATABASE_URL?.includes('postgresql://'), true)
    assert.equal(exported.plan?.env.NEXT_PUBLIC_APP_URL, 'https://example.com')
    assert.equal(exported.plan?.env.NODE_AUTH_TOKEN, 'ghp_from_auth_file_not_env')
    assert.equal(exported.plan?.env.STARFORGE_MODULE_SOURCE, 'registry')
    // Seeding must not ride on migrate/build.
    assert.equal(exported.plan?.setsSeeding, false)
    assert.equal(exported.plan?.env.STARFORGE_SEEDING, undefined)
  })

  it('pass: migrate and build plans require the env file', () => {
    const migrate = planMigrateStep()
    assert.equal(migrate.command, 'db:migrate')
    assert.equal(migrate.requiresEnvFile, true)
    assert.equal(migrate.createsPayloadSchema, false)
    assert.equal(migrate.dropsLeftoverPayloadSchema, true)

    const build = planBuildStep()
    assert.equal(build.command, 'build')
    assert.equal(build.requiresEnvFile, true)
    assert.equal(build.requiresNextPublicAppUrl, true)

    const starter = planBaseStarterStep()
    assert.equal(starter.command, 'starter')
    assert.equal(starter.requiresEnvFile, true)
    assert.equal(starter.runsSeed, false)
    assert.equal(starter.setsAllowProductionSeed, false)
    assert.equal(starter.replacesExistingContent, false)
  })

  it('fail: missing NEXT_PUBLIC_APP_URL is refused before build', () => {
    const exported = planEnvExportForNpmSteps({
      envFileContents: 'DATABASE_URL=postgresql://x\nREDIS_URL=redis://x\n',
    })
    assert.equal(exported.ok, false)
    assert.match(exported.detail, /NEXT_PUBLIC_APP_URL/)
  })
})

describe('install-configure does not create a payload schema', () => {
  it('pass: migrate plan never creates payload; export plan createsPayloadSchema is false', () => {
    assert.equal(planMigrateStep().createsPayloadSchema, false)
    const exported = planEnvExportForNpmSteps({ envFileContents: SAMPLE_ENV })
    assert.equal(exported.plan?.createsPayloadSchema, false)
  })
})

describe('install-configure owner signup without npm run seed', () => {
  it('pass: signup uses signUpEmail + STARFORGE_SEEDING=1 and never seed', () => {
    const planned = planOwnerSignup({
      email: 'owner@example.com',
      name: 'Site Owner',
      password: 'long-enough-password',
      confirmPassword: 'long-enough-password',
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.plan?.action, 'signup')
    if (planned.plan?.action !== 'signup') throw new Error('expected signup')
    assert.equal(planned.plan.usesSignUpEmail, true)
    assert.equal(planned.plan.seedingEnv, '1')
    assert.equal(planned.plan.runsSeed, false)
    assert.equal(planned.plan.insertsSfUsersByHand, false)
    assert.equal(planned.plan.setsAllowProductionSeed, false)
    assert.equal(planned.plan.writesPasswordToEnvFile, false)

    const childEnv = planOwnerSignupProcessEnv({
      DATABASE_URL: 'postgresql://x',
      NEXT_PUBLIC_APP_URL: 'https://example.com',
    })
    assert.equal(childEnv.STARFORGE_SEEDING, '1')
    assert.equal(childEnv.STARFORGE_ALLOW_PRODUCTION_SEED, undefined)
  })

  it('pass: blank password is generated once (min length)', () => {
    const planned = planOwnerSignup({
      email: 'owner@example.com',
      name: 'Site Owner',
      password: '',
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.printPasswordOnce, true)
    if (planned.plan?.action !== 'signup') throw new Error('expected signup')
    assert.equal(planned.plan.generatedPassword, true)
    assert.ok(planned.plan.password.length >= MIN_OWNER_PASSWORD_LENGTH)
  })

  it('fail: short password and mismatch are refused', () => {
    assert.equal(assertOwnerPassword('short', 'short').ok, false)
    assert.equal(
      planOwnerSignup({
        email: 'owner@example.com',
        name: 'Owner',
        password: 'long-enough-password',
        confirmPassword: 'different-password',
      }).ok,
      false,
    )
  })

  it('fail: password flags are not process arguments', () => {
    assert.equal(parseInstallConfigureArgs(['--password', 'secret']).ok, false)
    assert.equal(parseInstallConfigureArgs(['--owner-password=x']).ok, false)
    assert.equal(parseInstallConfigureArgs(['--yes', '--module-ids=product:audit']).ok, true)
  })
})

describe('install-configure second run does not create another owner', () => {
  it('pass: existing owner skips signup; second-run plan never replaces secrets', () => {
    const planned = planOwnerSignup({
      email: 'owner@example.com',
      name: 'Site Owner',
      password: 'long-enough-password',
      confirmPassword: 'long-enough-password',
      existingOwnerEmail: 'owner@example.com',
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.plan?.action, 'skip')
    if (planned.plan?.action !== 'skip') throw new Error('expected skip')
    assert.equal(planned.plan.runsSeed, false)
    assert.equal(planned.plan.insertsSfUsersByHand, false)
    assert.equal(planned.plan.setsAllowProductionSeed, false)

    const second = planSecondConfigureRun()
    assert.equal(second.createsSecondOwner, false)
    assert.equal(second.replacesSecrets, false)
    assert.equal(second.runsSeed, false)
    assert.equal(second.setsAllowProductionSeed, false)
  })

  it('pass: allowlist builder keeps default pack + chosen optional registry rows', () => {
    const built = buildAllowlistForSelection({
      selectedIds: [...DEFAULT_PACK_MODULE_IDS, 'product:audit'],
    })
    assert.equal(built.ok, true)
    assert.ok(built.allowlist?.modules.includes(CONSENT_MODULE_ID))
    assert.ok(built.allowlist?.modules.includes('product:audit'))
    assert.equal(
      built.allowlist?.registryPackages[CONSENT_MODULE_ID]?.name,
      CONSENT_PACKAGE_NAME,
    )
    assert.equal(
      built.allowlist?.registryPackages['product:audit']?.name,
      '@seraxes/module-audit',
    )
    assert.equal(built.allowlist?.registryPackages['product:social'], undefined)
  })
})
