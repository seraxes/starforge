/**
 * Host shim — server door lives in `@seraxes/module-chat`.
 *
 * Re-export the installed package. Core Update keeps the pinned Chat version,
 * so a named import of a newer export fails the build.
 *
 * Account doors: exportOwnChatRecord / hideOwnedChatContent /
 * purgeOwnChatRecord on `chat-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export * from '@seraxes/module-chat/api.server'
export type * from '@seraxes/module-chat/api.server'
