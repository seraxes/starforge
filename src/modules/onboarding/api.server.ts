/**
 * Host shim — server door lives in `@seraxes/module-onboarding`.
 *
 *   import {
 *     listOnboardingStatuses,
 *     getOnboardingIdentityFacts,
 *     inviteOnboardingPersonDoor,
 *   } from '@/modules/onboarding/api.server'
 *
 * Other packs must call this path only — not the package store or schema.
 *
 * Re-export the installed package. Core Update keeps the pinned Onboarding
 * version, so a named import of a newer export fails the build.
 *
 * Account doors: exportOwnOnboardingRecord / hideOwnedOnboardingContent /
 * purgeOwnOnboardingRecord on `onboarding-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export * from '@seraxes/module-onboarding/api.server'
export type * from '@seraxes/module-onboarding/api.server'
