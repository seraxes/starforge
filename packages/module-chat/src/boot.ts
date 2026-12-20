/**
 * product:chat process boot.
 *
 * Idempotent. Returns immediately when Chat is toggled off, so
 * chat.draftSweep is not armed.
 */

import { isCatalogBootEnabled } from '@/core/modules/module-boot'

export async function bootChat(options?: {
  isEnabled?: () => Promise<boolean>
}): Promise<void> {
  try {
    const enabled = options?.isEnabled
      ? await options.isEnabled()
      : await (async () => {
          const { MODULE_IDS } = await import('@/core/settings')
          return isCatalogBootEnabled(MODULE_IDS.chat)
        })()
    if (!enabled) return

    const { ensureChatDraftSweep } = await import('./sweep')
    ensureChatDraftSweep()
  } catch (error) {
    console.error('[chat] boot failed', error)
    /* pack missing / migrate pending */
  }
}
