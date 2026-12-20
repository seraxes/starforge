/**
 * Host shim — server door lives in `@seraxes/module-documents`.
 *
 * Callers (Onboarding, Resources, …) import `@/modules/documents/api.server`
 * only. Do not import the package store or schema.
 *
 * Re-export the installed package. Core Update keeps the pinned Documents
 * version, so a named import of a newer export fails the build.
 *
 * Account doors: exportOwnDocumentsRecord / hideOwnedDocumentsContent /
 * purgeOwnDocumentsRecord on `documents-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export * from '@seraxes/module-documents/api.server'
export type * from '@seraxes/module-documents/api.server'
