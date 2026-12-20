/**
 * Call the installed Chat server door by name.
 * Core Update keeps the pinned Chat package, so a missing method must not
 * fail the build or throw.
 */

import 'server-only'

import * as chatApiServer from './api.server'

export type ChatDoorOk<T> = { ok: false; reason: 'disabled' } | { ok: true; value: T }

export function chatServerMethod<T>(name: string): T | null {
  const value = (chatApiServer as Record<string, unknown>)[name]
  return typeof value === 'function' ? (value as T) : null
}

export async function callChatDoor<T>(
  name: string,
  input?: unknown,
): Promise<ChatDoorOk<T> | null> {
  const method = chatServerMethod<(payload?: unknown) => Promise<ChatDoorOk<T>>>(name)
  if (!method) return null
  return method(input)
}

export async function chatInboxDoorReady(): Promise<boolean> {
  return chatServerMethod('listInbox') != null
}
