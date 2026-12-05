/**
 * Support channel subscribe ACL — used by /api/realtime for support:inbox (S5).
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { viewerMayAccessAdminResource } from '@/core/acl/access'
import { listGroupIdsForUser } from '@/core/acl/members'
import { userIsAppAdmin } from '@/core/auth/admin'
import { db, sfUsers } from '@/core/db'

import { decideSupportChannelSubscribe } from './mail-rules'
import { SUPPORT_INBOX_CHANNEL } from './triggers'

/**
 * True when the user may subscribe to support:inbox.
 * Only that channel; app admin or admin.support view. Members and other channels refused.
 */
export async function canSubscribeSupportChannel(
  userId: string,
  channel: string,
): Promise<boolean> {
  const uid = String(userId ?? '').trim()
  const ch = String(channel ?? '').trim()
  if (!uid || !ch) return false
  if (ch !== SUPPORT_INBOX_CHANNEL) return false

  try {
    const rows = await db
      .select({
        id: sfUsers.id,
        role: sfUsers.role,
        email: sfUsers.email,
        banned: sfUsers.banned,
      })
      .from(sfUsers)
      .where(eq(sfUsers.id, uid))
      .limit(1)
    const user = rows[0]
    if (!user || user.banned) return false

    if (userIsAppAdmin(user)) {
      return decideSupportChannelSubscribe({
        channel: ch,
        isAppAdmin: true,
        hasSupportView: false,
      })
    }

    const groupIds = await listGroupIdsForUser(uid)
    const hasSupportView = await viewerMayAccessAdminResource(
      {
        userId: uid,
        isRegistered: true,
        isAppAdmin: false,
        groupIds,
      },
      'admin.support',
      'view',
    ).catch(() => false)

    return decideSupportChannelSubscribe({
      channel: ch,
      isAppAdmin: false,
      hasSupportView,
    })
  } catch {
    return false
  }
}
