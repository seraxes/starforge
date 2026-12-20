'use server'

import {
  refreshCurrentRoute,
  revalidatePath,
} from '@/core/content/defer-revalidate'

import {
  getAdminAccessViewer,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { callChatDoor } from '../pinned-door'

export type ChatAdminActionState = {
  error?: string
  ok?: boolean
  status?: 'open' | 'resolved'
  chatAccess?: 'enabled' | 'disabled'
}

async function requireChatQueue(): Promise<ChatAdminActionState | null> {
  const viewer = await getAdminAccessViewer()
  const allowed =
    viewer.isAppAdmin ||
    (await viewerMayAccessAdminResource(viewer, 'admin.chat', 'edit'))
  if (!allowed) {
    return { error: 'Sign in with Chat report access to review the queue.' }
  }
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) {
    return { error: 'Chat is disabled. Enable it under Settings → Modules.' }
  }
  return null
}

export async function resolveChatReportAction(
  _prev: ChatAdminActionState,
  formData: FormData,
): Promise<ChatAdminActionState> {
  const denied = await requireChatQueue()
  if (denied) return denied

  const reportId = String(formData.get('reportId') ?? '').trim()
  const statusRaw = String(formData.get('status') ?? '').trim()
  const status = statusRaw === 'resolved' ? 'resolved' : 'open'
  const viewer = await getAdminAccessViewer()
  const canManageChat = await viewerMayAccessAdminResource(
    viewer,
    'admin.chat',
    'edit',
  )
  const door = await callChatDoor<
    | { ok: true; report: { status: 'open' | 'resolved' } }
    | { ok: false; reason: 'refused' }
  >('resolveChatReport', {
    reportId,
    status,
    isAppAdmin: viewer.isAppAdmin,
    canManageChat,
  })
  if (!door?.ok || !door.value.ok) {
    return { error: 'That report could not be saved.' }
  }
  revalidatePath('/admin/chat')
  refreshCurrentRoute()
  return { ok: true, status: door.value.report.status }
}

export async function tombstoneReportedMessageAction(
  _prev: ChatAdminActionState,
  formData: FormData,
): Promise<ChatAdminActionState> {
  const denied = await requireChatQueue()
  if (denied) return denied

  const messageId = String(formData.get('messageId') ?? '').trim()
  const viewer = await getAdminAccessViewer()
  const canManageChat = await viewerMayAccessAdminResource(
    viewer,
    'admin.chat',
    'edit',
  )
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'tombstoneMessage',
    {
      actorUserId: viewer.userId ?? '',
      messageId,
      isAppAdmin: viewer.isAppAdmin,
      canManageChat,
    },
  )
  if (!door?.ok || !door.value.ok) {
    return { error: 'That message could not be removed.' }
  }
  revalidatePath('/admin/chat')
  refreshCurrentRoute()
  return { ok: true }
}

/** Staff write: disable or re-enable one member’s chat. Never opens an inbox. */
export async function setMemberChatAccessAction(
  _prev: ChatAdminActionState,
  formData: FormData,
): Promise<ChatAdminActionState> {
  const denied = await requireChatQueue()
  if (denied) return denied

  const userId = String(formData.get('userId') ?? '').trim()
  const access = String(formData.get('chatAccess') ?? '').trim()
  if (!userId || (access !== 'enabled' && access !== 'disabled')) {
    return { error: 'Choose Enabled or Disabled.' }
  }
  const viewer = await getAdminAccessViewer()
  const canManageChat = await viewerMayAccessAdminResource(viewer, 'admin.chat', 'edit')
  const door = await callChatDoor<
    | { ok: true; userId: string; chatDisabledAt: Date | null }
    | { ok: false; reason: 'refused' }
  >('setChatDisabled', {
    userId,
    disabled: access === 'disabled',
    isAppAdmin: viewer.isAppAdmin,
    canManageChat,
  })
  if (!door?.ok || !door.value.ok) {
    return { error: 'That member’s chat access could not be saved.' }
  }
  revalidatePath('/admin/chat')
  refreshCurrentRoute()
  return { ok: true, chatAccess: door.value.chatDisabledAt ? 'disabled' : 'enabled' }
}
