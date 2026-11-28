import 'server-only'

import { eq } from 'drizzle-orm'

import { db, sfAccounts } from '@/core/db'

import type { LinkedAccountRow } from './social-providers'

export type { ConnectedSignInView, LinkedAccountRow } from './social-providers'
export {
  buildConnectedSignInViews,
  listLinkableSocialProviders,
} from './social-providers'

export async function listLinkedAccountsForUser(
  userId: string,
): Promise<LinkedAccountRow[]> {
  const rows = await db
    .select({
      id: sfAccounts.id,
      providerId: sfAccounts.providerId,
      accountId: sfAccounts.accountId,
    })
    .from(sfAccounts)
    .where(eq(sfAccounts.userId, userId))
  return rows.map((row) => ({
    id: row.id,
    providerId: row.providerId,
    accountId: row.accountId,
  }))
}
