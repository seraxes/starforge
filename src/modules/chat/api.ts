/**
 * Host shim — client door lives in `@seraxes/module-chat`.
 *
 * Re-export the installed package. Core Update keeps the pinned Chat version,
 * so a named import of a newer export fails the build.
 *
 * Host UI helpers that must compile on Chat 0.1.0 live in `./client-rules`.
 */

export * from '@seraxes/module-chat/api'
export type * from '@seraxes/module-chat/api'
