import React from 'react'
import { getTranslations } from 'next-intl/server'

import type { AccessViewer } from '@/core/acl'
import { withLocalePrefix } from '@/core/i18n/path'
import type { AppLocale } from '@/core/i18n'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { PublicProfile, type Persona } from '@/modules/profiles/api.server'

import { reportMemberAction } from '../actions'
import { findFollow } from '../follows-store'
import { areBlocked } from '../friends-store'
import { getMemberBannedAt, isMemberAccountHidden } from '../members-store'
import { formatMutualFriendCount } from '../people'
import { countMutualFriendsBetween } from '../people-store'
import { findOpenMemberReport } from '../reports-store'
import { loadSocialModuleSettings } from '../settings'
import { FollowButton, UnfollowButton } from './FollowActions'
import { SocialMemberHeaderMenu } from './SocialMemberHeaderMenu'

async function fileMemberReport(formData: FormData): Promise<void> {
  'use server'
  await reportMemberAction({}, formData)
}

type Props = {
  locale: string
  persona: Persona
  memberSince: Date
  viewer: AccessViewer
  sessionUserId: string
}

/**
 * Member header: cover, identity, follow, mutual, admin edit, and section menu.
 * Used on the member page when `showMemberProfileOnPage` is on, and by the
 * `social-header` particle. Personal info is `social-intro`. Friends is
 * `social-member-friends`. Albums is `social-member-albums`.
 */
export async function SocialMemberProfileBlock({
  locale,
  persona,
  memberSince,
  viewer,
  sessionUserId,
}: Props) {
  const ownerUserId = persona.userId
  const viewerId = viewer.userId?.trim() || null

  const [blocked, viewerHidden, ownerHidden, viewerBannedAt, ownerBannedAt] =
    viewerId && viewerId !== ownerUserId
      ? await Promise.all([
          areBlocked(viewerId, ownerUserId),
          isMemberAccountHidden(viewerId),
          isMemberAccountHidden(ownerUserId),
          getMemberBannedAt(viewerId),
          getMemberBannedAt(ownerUserId),
        ])
      : [false, false, false, null, null]
  const interact = {
    isBlocked: blocked,
    actorHidden: viewerHidden,
    otherHidden: ownerHidden,
    actorBannedAt: viewerBannedAt,
    otherBannedAt: ownerBannedAt,
  }

  const existingFollow =
    sessionUserId && sessionUserId !== ownerUserId
      ? await findFollow(sessionUserId, ownerUserId)
      : null
  const canOfferFollow =
    Boolean(sessionUserId) &&
    sessionUserId !== ownerUserId &&
    !interact.isBlocked &&
    !interact.actorHidden &&
    !interact.otherHidden

  const mutualFriendCount =
    sessionUserId && sessionUserId !== ownerUserId && !interact.isBlocked
      ? await countMutualFriendsBetween(sessionUserId, ownerUserId)
      : 0
  const mutualLabel = formatMutualFriendCount(mutualFriendCount)

  const followControl = canOfferFollow ? (
    existingFollow ? (
      <UnfollowButton userId={ownerUserId} />
    ) : (
      <FollowButton userId={ownerUserId} />
    )
  ) : null

  const settings = await getSiteSettings()
  const chatOn = isCatalogModuleEnabled(settings, MODULE_IDS.chat)
  const canOfferMessage =
    chatOn && Boolean(sessionUserId) && sessionUserId !== ownerUserId
  const messageControl = canOfferMessage ? (
    <a
      className="sf-social-follow-btn"
      href={`${withLocalePrefix('/messages', locale as AppLocale)}?with=${encodeURIComponent(ownerUserId)}`}
    >
      {(await getTranslations('product:social'))('memberMessage')}
    </a>
  ) : null

  const canOfferReport = Boolean(sessionUserId) && sessionUserId !== ownerUserId
  let reportControl: React.ReactNode = null
  if (canOfferReport) {
    const [t, pack, openReport] = await Promise.all([
      getTranslations('product:social'),
      loadSocialModuleSettings(),
      findOpenMemberReport(sessionUserId, ownerUserId),
    ])
    const enabled = pack.settings.enabledReportReasons
    const reasons = [
      enabled.includes('spam') ? { reason: 'spam', label: t('storyReportSpam') } : null,
      enabled.includes('harassment')
        ? { reason: 'harassment', label: t('storyReportHarassment') }
        : null,
    ].filter((row): row is { reason: string; label: string } => row != null)
    reportControl =
      reasons.length > 0 ? (
        <details className="sf-social-follow-action">
          <summary className="sf-social-follow-btn">
            {openReport ? t('storyReportSent') : t('memberReport')}
          </summary>
          <form action={fileMemberReport} className="sf-social-follow-action">
            <input type="hidden" name="userId" value={ownerUserId} />
            {reasons.map((row) => (
              <button
                key={row.reason}
                type="submit"
                name="reason"
                value={row.reason}
                className="sf-social-follow-btn"
              >
                {row.label}
              </button>
            ))}
          </form>
        </details>
      ) : null
  }

  return (
    <div className="sf-social-member-header">
      <PublicProfile
        persona={persona}
        locale={locale}
        memberSince={memberSince}
        section="header"
        adminEditHref={
          viewer.isAppAdmin ? `/admin/profiles/${persona.userId}` : undefined
        }
        underName={
          mutualLabel ? (
            <p className="sf-social-member-mutual layout-muted" aria-label="Mutual friends">
              {mutualLabel}
            </p>
          ) : null
        }
        headerExtra={
          followControl || messageControl || reportControl ? (
            <>
              {followControl}
              {messageControl}
              {reportControl}
            </>
          ) : null
        }
      />
      <SocialMemberHeaderMenu />
    </div>
  )
}
