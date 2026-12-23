'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { MemberMediaPicker } from '@/modules/media/api'
import { EmojiInsertButton } from '@/modules/rich-editor/api'

import {
  acceptGroupInviteAction,
  addGroupDocumentAction,
  announceGroupPostAction,
  approveGroupHoldAction,
  approveGroupJoinAction,
  assignGroupRankAction,
  createGroupRankAction,
  createGroupWallPostAction,
  declineGroupInviteAction,
  declineGroupJoinAction,
  deleteGroupAction,
  inviteToGroupAction,
  joinGroupAction,
  leaveGroupAction,
  rejectGroupHoldAction,
  removeGroupMemberAction,
  renameGroupAction,
  restoreGroupModeratorHideAction,
  setGroupFormDefinitionAction,
  setGroupMemberRoleAction,
  setGroupModerationAction,
  stickyGroupPostAction,
  transferGroupAction,
  updateGroupRankAction,
  type SocialGroupActionState,
} from '../actions'
import type { GroupMemberRecord, GroupModeration, GroupVisibility } from '../groups'
import type { GroupDocumentRecord, GroupRankRecord } from '../group-tools'

const RANK_FLAG_FIELDS = [
  ['canSetRank', 'groupWizardRankFlagSetRank'],
  ['canRecruit', 'groupWizardRankFlagRecruit'],
  ['canRemoveMember', 'groupWizardRankFlagRemove'],
  ['canAnnounce', 'groupWizardRankFlagAnnounce'],
  ['canSetSticky', 'groupWizardRankFlagSticky'],
  ['canModerateGroup', 'groupWizardRankFlagModerate'],
  ['canCreateAlbums', 'groupWizardRankFlagAlbums'],
  ['canManageDocuments', 'groupWizardRankFlagAssets'],
  ['canManageCalendar', 'groupWizardRankFlagCalendar'],
] as const

const initial: SocialGroupActionState = {}

export function JoinGroupButton({
  groupId,
  visibility,
}: {
  groupId: string
  visibility: GroupVisibility
}) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(joinGroupAction, initial)
  return (
    <form action={action} className="sf-social-join-group">
      <input type="hidden" name="groupId" value={groupId} />
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
        {pending
          ? t('working')
          : visibility === 'closed'
            ? t('requestToJoin')
            : t('joinGroup')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AcceptGroupInviteButton({ groupId }: { groupId: string }) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(acceptGroupInviteAction, initial)
  return (
    <form action={action} className="sf-social-accept-invite">
      <input type="hidden" name="groupId" value={groupId} />
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
        {pending ? t('acceptingInvite') : t('acceptInvite')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function DeclineGroupInviteButton({ groupId }: { groupId: string }) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(declineGroupInviteAction, initial)
  return (
    <form action={action} className="sf-social-decline-invite">
      <input type="hidden" name="groupId" value={groupId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('decliningInvite') : t('declineInvite')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function LeaveGroupButton({ groupId }: { groupId: string }) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(leaveGroupAction, initial)
  return (
    <form action={action} className="sf-social-leave-group">
      <input type="hidden" name="groupId" value={groupId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('leavingGroup') : t('leaveGroup')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function PendingJoinRequestsList({
  groupId,
  requests,
}: {
  groupId: string
  requests: GroupMemberRecord[]
}) {
  const t = useTranslations('product:social')
  if (requests.length === 0) {
    return <p className="layout-muted">{t('noPendingJoinRequests')}</p>
  }
  return (
    <ul className="sf-social-pending-joins">
      {requests.map((row) => (
        <li key={row.id} className="sf-social-control-row">
          <span>{row.userId}</span>
          <ApproveGroupJoinButton groupId={groupId} targetUserId={row.userId} />
          <DeclineGroupJoinButton groupId={groupId} targetUserId={row.userId} />
        </li>
      ))}
    </ul>
  )
}

export function ApproveGroupJoinButton({
  groupId,
  targetUserId,
}: {
  groupId: string
  targetUserId: string
}) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(approveGroupJoinAction, initial)
  return (
    <form action={action} className="sf-social-approve-join">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="targetUserId" value={targetUserId} />
      <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
        {pending ? t('approvingJoinRequest') : t('approveJoinRequest')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function DeclineGroupJoinButton({
  groupId,
  targetUserId,
}: {
  groupId: string
  targetUserId: string
}) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(declineGroupJoinAction, initial)
  return (
    <form action={action} className="sf-social-decline-join">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="targetUserId" value={targetUserId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('decliningJoinRequest') : t('declineJoinRequest')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function InviteToGroupForm({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(inviteToGroupAction, initial)
  return (
    <form action={action} className="sf-social-invite-group sf-social-control-row">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>Member user id</span>
        <input
          type="text"
          name="inviteeUserId"
          required
          disabled={pending}
          placeholder="User id"
        />
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Inviting…' : 'Invite'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function GroupWallComposer({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(createGroupWallPostAction, initial)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  return (
    <form action={action} className="sf-social-composer sf-social-group-composer">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>Post to the wall</span>
        <textarea
          ref={bodyRef}
          name="body"
          rows={3}
          maxLength={8000}
          placeholder="Write a post…"
          disabled={pending}
        />
      </label>
      <div className="sf-social-control-row">
        <EmojiInsertButton disabled={pending} targetRef={bodyRef} />
        <button type="submit" className="sf-social-btn sf-social-btn-primary" disabled={pending}>
          {pending ? 'Posting…' : 'Post'}
        </button>
      </div>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function GroupHoldActions({
  postId,
  held,
  hidden,
}: {
  postId: string
  held: boolean
  hidden: boolean
}) {
  const t = useTranslations('product:social')
  const [approveState, approveAction, approvePending] = useActionState(
    approveGroupHoldAction,
    initial,
  )
  const [rejectState, rejectAction, rejectPending] = useActionState(
    rejectGroupHoldAction,
    initial,
  )
  const [restoreState, restoreAction, restorePending] = useActionState(
    restoreGroupModeratorHideAction,
    initial,
  )
  if (!held && !hidden) return null
  const error = approveState.error || rejectState.error || restoreState.error
  return (
    <div className="sf-social-control-row sf-social-group-hold-actions">
      {held ? (
        <>
          <form action={approveAction}>
            <input type="hidden" name="postId" value={postId} />
            <button
              type="submit"
              className="sf-social-btn sf-social-btn-primary"
              disabled={approvePending}
            >
              {approvePending ? t('approvingGroupHold') : t('approveGroupHold')}
            </button>
          </form>
          <form action={rejectAction}>
            <input type="hidden" name="postId" value={postId} />
            <button
              type="submit"
              className="sf-social-btn"
              disabled={rejectPending}
            >
              {rejectPending ? t('rejectingGroupHold') : t('rejectGroupHold')}
            </button>
          </form>
        </>
      ) : null}
      {hidden ? (
        <form action={restoreAction}>
          <input type="hidden" name="postId" value={postId} />
          <button
            type="submit"
            className="sf-social-btn"
            disabled={restorePending}
          >
            {restorePending
              ? t('restoringGroupModeratorHide')
              : t('restoreGroupModeratorHide')}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="sf-social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function RankFlagFields({
  pending,
  rank,
  ranks,
}: {
  pending: boolean
  rank?: GroupRankRecord
  ranks: GroupRankRecord[]
}) {
  const t = useTranslations('product:social')
  return (
    <>
      {RANK_FLAG_FIELDS.map(([key, labelKey]) => (
        <label key={key} className="settings-field settings-flag">
          <span>{t(labelKey)}</span>
          <input
            type="checkbox"
            name={key}
            defaultChecked={rank ? Boolean(rank[key]) : false}
            disabled={pending}
          />
        </label>
      ))}
      {ranks.length > 0 ? (
        <fieldset className="sf-social-group-rank-assignable">
          <legend>{t('groupToolsAssignableRanks')}</legend>
          {ranks.map((row) => (
            <label key={row.id} className="settings-field settings-flag">
              <span>{row.name}</span>
              <input
                type="checkbox"
                name="assignableRankIds"
                value={row.id}
                defaultChecked={rank?.assignableRankIds.includes(row.id) ?? false}
                disabled={pending}
              />
            </label>
          ))}
        </fieldset>
      ) : null}
    </>
  )
}

export function RenameGroupForm({
  groupId,
  name,
}: {
  groupId: string
  name: string
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(renameGroupAction, initial)
  const [groupName, setGroupName] = useState(name)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])
  return (
    <form
      key={`${groupId}:${name}`}
      action={action}
      className="sf-social-rename-group sf-social-control-row"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>{t('groupToolsRenameLabel')}</span>
        <input
          type="text"
          name="name"
          maxLength={120}
          required
          value={groupName}
          onChange={(event) => setGroupName(event.target.value)}
          disabled={pending}
        />
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsRenameSaving') : t('groupToolsRenameSave')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function SetGroupModerationForm({
  groupId,
  moderation,
}: {
  groupId: string
  moderation: GroupModeration
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(setGroupModerationAction, initial)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])
  return (
    <form
      key={`${groupId}:${moderation}`}
      action={action}
      className="sf-social-set-moderation sf-social-control-row"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>{t('groupToolsModerationTitle')}</span>
        <select name="moderation" defaultValue={moderation} disabled={pending}>
          <option value="not_moderated">{t('groupToolsModerationNotModerated')}</option>
          <option value="moderated">{t('groupToolsModerationModerated')}</option>
          <option value="admins_only">{t('groupToolsModerationAdminsOnly')}</option>
        </select>
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsModerationSaving') : t('groupToolsModerationSave')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function CreateGroupRankForm({
  groupId,
  ranks,
}: {
  groupId: string
  ranks: GroupRankRecord[]
}) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(createGroupRankAction, initial)
  return (
    <form action={action} className="sf-social-create-rank">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>{t('groupWizardRankNameLabel')}</span>
        <input type="text" name="name" maxLength={80} required disabled={pending} />
      </label>
      <RankFlagFields pending={pending} ranks={ranks} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsRankSaving') : t('groupToolsRankAdd')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function EditGroupRankForm({
  groupId,
  rank,
  ranks,
}: {
  groupId: string
  rank: GroupRankRecord
  ranks: GroupRankRecord[]
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(updateGroupRankAction, initial)
  const [rankName, setRankName] = useState(rank.name)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])
  return (
    <form
      key={`${rank.id}:${rank.name}:${String(rank.updatedAt)}`}
      action={action}
      className="sf-social-edit-rank sf-social-group-rank-card"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="rankId" value={rank.id} />
      <label className="settings-field">
        <span>{t('groupWizardRankNameLabel')}</span>
        <input
          type="text"
          name="name"
          maxLength={80}
          required
          value={rankName}
          onChange={(event) => setRankName(event.target.value)}
          disabled={pending}
        />
      </label>
      <RankFlagFields pending={pending} rank={rank} ranks={ranks} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsRankSaving') : t('groupToolsRankSave')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AssignGroupRankForm({
  groupId,
  members,
  ranks,
  actorUserId,
  assignableRankIds,
  structural,
}: {
  groupId: string
  members: GroupMemberRecord[]
  ranks: GroupRankRecord[]
  actorUserId: string
  assignableRankIds?: readonly string[]
  structural?: boolean
}) {
  const t = useTranslations('product:social')
  const [state, action, pending] = useActionState(assignGroupRankAction, initial)
  const allowed = new Set((assignableRankIds ?? []).map((id) => id.trim()).filter(Boolean))
  const assignableMembers = members.filter((row) => {
    if (row.role !== 'member' || row.userId === actorUserId) return false
    if (structural) return true
    const current = row.rankId?.trim() || ''
    return Boolean(current && allowed.has(current))
  })
  const assignableRanks = structural
    ? ranks
    : ranks.filter((row) => allowed.has(row.id))
  if (assignableMembers.length === 0 || assignableRanks.length === 0) return null
  return (
    <form action={action} className="sf-social-assign-rank sf-social-control-row">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>{t('groupToolsAssignMember')}</span>
        <select name="targetUserId" required disabled={pending} defaultValue="">
          <option value="" disabled>
            {t('groupFormChoose')}
          </option>
          {assignableMembers.map((row) => (
            <option key={row.id} value={row.userId}>
              {row.userId}
            </option>
          ))}
        </select>
      </label>
      <label className="settings-field">
        <span>{t('groupToolsAssignRank')}</span>
        <select name="rankId" required disabled={pending} defaultValue="">
          <option value="" disabled>
            {t('groupFormChoose')}
          </option>
          {assignableRanks.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsRankSaving') : t('groupToolsAssignSave')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function SetGroupMemberRoleForm({
  groupId,
  members,
}: {
  groupId: string
  members: GroupMemberRecord[]
}) {
  const [state, action, pending] = useActionState(setGroupMemberRoleAction, initial)
  const candidates = members.filter((row) => row.role !== 'owner')
  if (candidates.length === 0) return null
  return (
    <form action={action} className="sf-social-set-role sf-social-control-row">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>Member</span>
        <select name="targetUserId" required disabled={pending} defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {candidates.map((row) => (
            <option key={row.id} value={row.userId}>
              {row.userId} ({row.role})
            </option>
          ))}
        </select>
      </label>
      <label className="settings-field">
        <span>Role</span>
        <select name="role" defaultValue="admin" disabled={pending}>
          <option value="admin">Admin</option>
          <option value="member">Member</option>
        </select>
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Saving…' : 'Set role'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function RemoveGroupMemberForm({
  groupId,
  members,
  actorUserId,
}: {
  groupId: string
  members: GroupMemberRecord[]
  actorUserId: string
}) {
  const [state, action, pending] = useActionState(removeGroupMemberAction, initial)
  const removable = members.filter((row) => row.userId !== actorUserId)
  if (removable.length === 0) return null
  return (
    <form action={action} className="sf-social-remove-member sf-social-control-row">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>Remove member</span>
        <select name="targetUserId" required disabled={pending} defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {removable.map((row) => (
            <option key={row.id} value={row.userId}>
              {row.userId} ({row.role})
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Removing…' : 'Remove'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function AddGroupDocumentForm({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(addGroupDocumentAction, initial)
  const [mediaId, setMediaId] = React.useState('')
  return (
    <form action={action} className="sf-social-add-document">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      <label className="settings-field">
        <span>Title</span>
        <input type="text" name="title" maxLength={200} disabled={pending} />
      </label>
      <div className="settings-field settings-field-wide">
        <span>File</span>
        <MemberMediaPicker
          label="Choose file"
          value={mediaId}
          onChange={setMediaId}
          context="social-group-document"
          chrome="public"
          shape="wide"
          disabled={pending}
          hint="File stays in Media."
        />
      </div>
      <button type="submit" className="sf-social-btn" disabled={pending || !mediaId}>
        {pending ? 'Adding…' : 'Add document'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function GroupDocumentsList({ documents }: { documents: GroupDocumentRecord[] }) {
  if (documents.length === 0) {
    return <p className="layout-muted">No documents yet.</p>
  }
  return (
    <ul className="sf-social-group-documents">
      {documents.map((doc) => (
        <li key={doc.id}>
          <a href={`/api/media/${encodeURIComponent(doc.mediaId)}`} target="_blank" rel="noreferrer">
            {doc.title || doc.mediaId}
          </a>
        </li>
      ))}
    </ul>
  )
}

export function AnnounceGroupPostButton({
  groupId,
  postId,
}: {
  groupId: string
  postId: string
}) {
  const [state, action, pending] = useActionState(announceGroupPostAction, initial)
  return (
    <form action={action} className="sf-social-announce-post">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="postId" value={postId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Pinning…' : 'Announce'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function StickyGroupPostButton({
  groupId,
  postId,
}: {
  groupId: string
  postId: string
}) {
  const [state, action, pending] = useActionState(stickyGroupPostAction, initial)
  return (
    <form action={action} className="sf-social-sticky-post">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="postId" value={postId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Pinning…' : 'Sticky'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function SetGroupFormDefinitionForm({
  groupId,
  formDefinitionId,
}: {
  groupId: string
  formDefinitionId: string | null
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, action, pending] = useActionState(setGroupFormDefinitionAction, initial)
  const [formId, setFormId] = useState(formDefinitionId ?? '')
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])
  return (
    <form
      key={`${groupId}:${formDefinitionId ?? ''}`}
      action={action}
      className="sf-social-set-form sf-social-control-row"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>{t('groupToolsJoinFormId')}</span>
        <input
          type="text"
          name="formDefinitionId"
          value={formId}
          onChange={(event) => setFormId(event.target.value)}
          maxLength={120}
          disabled={pending}
          placeholder={t('groupToolsJoinFormPlaceholder')}
        />
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? t('groupToolsJoinFormSaving') : t('groupToolsJoinFormSave')}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function TransferGroupForm({
  groupId,
  members,
  ownerUserId,
}: {
  groupId: string
  members: GroupMemberRecord[]
  ownerUserId: string
}) {
  const [state, action, pending] = useActionState(transferGroupAction, initial)
  const candidates = members.filter((row) => row.userId !== ownerUserId)
  if (candidates.length === 0) return null
  return (
    <form action={action} className="sf-social-transfer-group sf-social-control-row">
      <input type="hidden" name="groupId" value={groupId} />
      <label className="settings-field">
        <span>New owner</span>
        <select name="newOwnerUserId" required disabled={pending} defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {candidates.map((row) => (
            <option key={row.id} value={row.userId}>
              {row.userId}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Transferring…' : 'Transfer'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}

export function DeleteGroupButton({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(deleteGroupAction, initial)
  return (
    <form action={action} className="sf-social-delete-group">
      <input type="hidden" name="groupId" value={groupId} />
      <button type="submit" className="sf-social-btn" disabled={pending}>
        {pending ? 'Deleting…' : 'Delete group'}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
