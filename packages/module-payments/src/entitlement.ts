import 'server-only'

import { eq } from 'drizzle-orm'

import { requireAdminArea } from '@/core/acl/access'
import { userIsAppAdmin } from '@/core/auth/admin'
import { db } from '@/core/db'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { sfPayCollectEntitlements } from '@/modules/payments/schema'

/**
 * Collect capability — stub table while Subscriptions is off;
 * registered resolver (`payments.collect`) when product:subscriptions is enabled.
 * Do not grow sf_pay_collect_entitlements into plans/periods.
 * Payments must not import Subscriptions — advanced packs register the resolver.
 */

export type CollectCapabilityResolver = (userId: string) => Promise<boolean>

let collectCapabilityResolver: CollectCapabilityResolver | null = null

/** Subscriptions (or a test double) registers the live entitlement check. */
export function registerCollectCapabilityResolver(fn: CollectCapabilityResolver): void {
  collectCapabilityResolver = fn
}

/** True after Subscriptions boot has registered the live collect check. */
export function isCollectCapabilityResolverRegistered(): boolean {
  return collectCapabilityResolver != null
}

async function subscriptionsOwnsCollect(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.subscriptions)
  } catch {
    return false
  }
}

export async function hasCollectCapability(userId: string): Promise<boolean> {
  const id = userId.trim()
  if (!id) return false

  if (await subscriptionsOwnsCollect()) {
    if (!collectCapabilityResolver) return false
    try {
      return await collectCapabilityResolver(id)
    } catch {
      return false
    }
  }

  try {
    const rows = await db
      .select()
      .from(sfPayCollectEntitlements)
      .where(eq(sfPayCollectEntitlements.userId, id))
      .limit(1)
    return Boolean(rows[0]?.canCollectPayments)
  } catch {
    return false
  }
}

export async function grantCollectCapability(
  userId: string,
  source = 'stub',
): Promise<void> {
  if (await subscriptionsOwnsCollect()) {
    // Live entitlement comes from subscription periods — do not write the stub.
    return
  }
  const id = userId.trim()
  if (!id) return
  await db
    .insert(sfPayCollectEntitlements)
    .values({ userId: id, canCollectPayments: true, source })
    .onConflictDoUpdate({
      target: sfPayCollectEntitlements.userId,
      set: { canCollectPayments: true, source, updatedAt: new Date() },
    })
}

/**
 * User may manage merchant collect for `userId` when:
 * - signed in with ACL `admin.payments-merchant` (app admins always pass), and
 * - target is self (or actor is app admin), and
 * - collect entitlement is on (auto-grant stub after ACL for self when Subscriptions is off).
 */
export async function assertMayCollect(
  userId: string,
): Promise<{ ok: true; actorUserId: string } | { ok: false; error: string }> {
  const session = await requireAdminArea('admin.payments-merchant', 'manage')
  if (!session?.user?.id) {
    return {
      ok: false,
      error: 'Sign in with Merchant payments access (ACL → Payments merchant).',
    }
  }

  const actorId = session.user.id
  const appAdmin = userIsAppAdmin(session.user)
  if (actorId !== userId.trim() && !appAdmin) {
    return { ok: false, error: 'You may only manage your own merchant profile.' }
  }

  const target = userId.trim() || actorId
  let capable = await hasCollectCapability(target)
  if (!capable && !(await subscriptionsOwnsCollect())) {
    // Stub when Subscriptions is off: ACL grant implies collect for self.
    if (target === actorId || appAdmin) {
      await grantCollectCapability(target, appAdmin ? 'admin-stub' : 'acl-stub')
      capable = true
    }
  }
  if (!capable) {
    return {
      ok: false,
      error: 'Premium collect is not enabled for this account (subscription required).',
    }
  }
  return { ok: true, actorUserId: actorId }
}

/**
 * Payments admin (`admin.payments`) may create/edit any merchant profile (keys, offer
 * switches, status) without the target holding `payments.collect` — backend setup.
 * When Subscriptions is off, admin edits also grant the collect stub so checkout can
 * be tested. Merchant self-service still goes through `assertMayCollect`.
 */
export async function assertMayManageMerchant(
  targetUserId: string,
): Promise<{ ok: true; actorUserId: string } | { ok: false; error: string }> {
  const target = targetUserId.trim()
  if (!target) return { ok: false, error: 'Missing user.' }

  const paymentsAdmin = await requireAdminArea('admin.payments', 'manage')
  if (paymentsAdmin?.user?.id) {
    if (!(await subscriptionsOwnsCollect())) {
      await grantCollectCapability(target, 'admin-stub')
    }
    return { ok: true, actorUserId: paymentsAdmin.user.id }
  }

  return assertMayCollect(target)
}
