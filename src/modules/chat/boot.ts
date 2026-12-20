/**
 * Host shim. Core Update keeps the pinned Chat package. Chat 0.1.0 has no boot.
 * A later pack exports `bootChat` from `@seraxes/module-chat/boot`; this loader
 * calls it when that export is present.
 */

import { loadOptionalPackModule } from '@/core/modules/load-optional-pack-export'

type ChatPackageBoot = {
  bootChat?: (options?: { isEnabled?: () => Promise<boolean> }) => Promise<void>
}

export async function bootChat(options?: {
  isEnabled?: () => Promise<boolean>
}): Promise<void> {
  try {
    const mod = await loadOptionalPackModule<ChatPackageBoot>(
      '@seraxes/module-chat/boot',
    )
    if (typeof mod?.bootChat !== 'function') return
    await mod.bootChat(options)
  } catch (error) {
    console.error('[chat] boot failed', error)
  }
}
