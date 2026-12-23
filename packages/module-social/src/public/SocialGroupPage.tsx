import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { listAlbumItems, listAlbumsForOwner } from '../albums-store'
import { feedOlderHref, readFeedCursor } from '../feed'
import {
  buildGroupPageShell,
  canManageGroupMembers,
  groupVisibleToViewer,
  isActiveGroupMember,
  type GroupMemberRecord,
} from '../groups'
import {
  actorMayCreateGroupAlbum,
  categorySupportsTeamTools,
  resolveGroupPermissions,
  type GroupRankRecord,
} from '../group-tools'
import {
  countActiveGroupMembers,
  findGroupBySlug,
  findGroupCategory,
  findGroupMembership,
  findGroupRank,
  listActiveGroupMembers,
  listGroupDocuments,
  listGroupRanks,
  listGroupWallPosts,
  listRequestedGroupMembers,
} from '../groups-store'
import { groupWallShowsHeader } from '../group-page-layout'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { memberFeedHref } from '../posts'
import { filterWallPostsForViewer } from '../posts-store'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { AlbumList, CreateAlbumForm } from './AlbumActions'
import { EntityReportControl } from './EntityReportControl'
import { FeedOlderLink } from './FeedOlderLink'
import { FeedPostList } from './FeedPostList'
import { SocialGroupHeader } from './SocialGroupHeader'
import { FeedTabs } from './FeedTabs'
import {
  AcceptGroupInviteButton,
  AddGroupDocumentForm,
  AnnounceGroupPostButton,
  StickyGroupPostButton,
  AssignGroupRankForm,
  CreateGroupRankForm,
  DeclineGroupInviteButton,
  DeleteGroupButton,
  EditGroupRankForm,
  GroupDocumentsList,
  GroupWallComposer,
  InviteToGroupForm,
  JoinGroupButton,
  LeaveGroupButton,
  PendingJoinRequestsList,
  RemoveGroupMemberForm,
  RenameGroupForm,
  SetGroupFormDefinitionForm,
  SetGroupMemberRoleForm,
  SetGroupModerationForm,
  TransferGroupForm,
} from './GroupActions'
import { GroupJoinIntake } from './GroupJoinIntake'
import { HostedEventsPanel } from './HostedEventsPanel'
import { resolveEntityTab, SocialEntityTabs } from './SocialEntityTabs'

type Args = {
  params: Promise<{ locale: string; slug: string }>
  searchParams: Promise<{ tab?: string; before?: string; beforeId?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam, slug } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  const group = await findGroupBySlug(slug)
  if (!group) return { title: `Not found — ${siteName}` }
  if (group.status === 'draft') {
    const session = await getAppSession()
    const userId = session?.user?.id ? String(session.user.id).trim() : ''
    const staff = userId ? await viewerMayModerateSocialContent(userId) : false
    if (!groupVisibleToViewer(group, userId, staff)) {
      return { title: `Not found — ${siteName}` }
    }
  }

  return {
    title: group.name,
    description: group.description || `Group on ${siteName}.`,
  }
}

function memberDisplayName(
  userId: string,
  persona: { displayName?: string | null; handle?: string | null } | null | undefined,
): string {
  const name = persona?.displayName?.trim()
  if (name) return name
  const handle = persona?.handle?.trim()
  if (handle) return `@${handle}`
  return userId
}

function GroupMembersRoster({
  members,
  personas,
  locale,
  ranks,
  founderLabel,
}: {
  members: GroupMemberRecord[]
  personas: Map<string, { displayName?: string | null; handle?: string | null; avatarMediaId?: string | null }>
  locale: string
  ranks: GroupRankRecord[]
  founderLabel: string
}) {
  return (
    <section className="sf-social-group-members" aria-label="Members">
      <h2 className="sf-social-section-heading">Members</h2>
      {members.length === 0 ? (
        <p className="layout-muted">No members yet.</p>
      ) : (
        <ul className="sf-social-group-members-list">
          {members.map((row) => {
            const persona = personas.get(row.userId)
            const name = memberDisplayName(row.userId, persona)
            const handle = persona?.handle?.trim() || ''
            const href = handle
              ? withLocalePrefix(memberFeedHref(handle), locale)
              : withLocalePrefix('/feed', locale)
            const avatar = personaMediaSrc(persona?.avatarMediaId)
            return (
              <li key={row.id} className="sf-social-group-members-item">
                <Link href={href} className="sf-social-group-members-link">
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatar}
                      alt=""
                      className="sf-social-group-members-avatar"
                      width={40}
                      height={40}
                    />
                  ) : (
                    <span className="sf-social-group-members-avatar sf-social-group-members-avatar-empty" />
                  )}
                  <span className="sf-social-group-members-meta">
                    <span className="sf-social-group-members-name">{name}</span>
                    <span className="sf-social-group-members-role layout-muted">
                      {row.role === 'owner'
                        ? founderLabel
                        : ranks.find((rank) => rank.id === row.rankId)?.name || row.role}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Group wall — `/feed/g/[slug]`. Non-members do not see wall posts. */
export default async function SocialGroupPage({ params, searchParams }: Args) {
  const { locale: localeParam, slug } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session, viewer, query] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    getAccessViewer(),
    searchParams,
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowGroups) notFound()

  const group = await findGroupBySlug(slug)
  if (!group) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const staffCanManageEarly = userId
    ? await viewerMayModerateSocialContent(userId)
    : false
  if (!groupVisibleToViewer(group, userId, staffCanManageEarly)) notFound()
  const groupPath = withLocalePrefix(`/feed/g/${group.slug}`, locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath: groupPath,
    viewerUserId: userId,
    settings: pack.settings,
  })
  const { loginHref, registerHref } = socialGuestAuthHrefs({
    locale,
    nextPath: groupPath,
    siteSettings: settings,
    packSettings: pack.settings,
  })
  const eventsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.events)

  const [membership, category, memberCount, staffCanManage, t] = await Promise.all([
    userId ? findGroupMembership(group.id, userId) : Promise.resolve(null),
    findGroupCategory(group.categoryId),
    countActiveGroupMembers(group.id),
    userId ? viewerMayModerateSocialContent(userId) : Promise.resolve(false),
    getTranslations('product:social'),
  ])
  const isMember = isActiveGroupMember(membership)
  const liveGroup = group.status === 'active'
  const activeTab = resolveEntityTab(
    query.tab,
    eventsEnabled,
    isMember ? 'wall' : 'about',
  )
  const shell = buildGroupPageShell({
    coverMediaId: group.coverMediaId,
    membership,
    extensions: group.extensions,
  })
  const canInvite = canManageGroupMembers(membership)
  const teamTools = categorySupportsTeamTools(category?.kind)
  const actorRank =
    membership?.rankId && teamTools ? await findGroupRank(membership.rankId) : null
  const perms = resolveGroupPermissions(membership, actorRank)
  const isGroupModerator = perms.canModerateGroup || staffCanManage
  const canPostWall =
    isMember &&
    liveGroup &&
    (group.moderation !== 'admins_only' || perms.isOwner || perms.isAdmin || staffCanManage)
  const canEditCover = canInvite || staffCanManage
  const canRecruit = perms.canRecruit || staffCanManage
  const canRemove = perms.canRemoveMember || staffCanManage
  const canEditGroupSettings = perms.isOwner || perms.isAdmin || staffCanManage
  const canReviewJoinRequests = canRecruit
  const showJoinFormEditor =
    canEditGroupSettings &&
    group.visibility === 'closed' &&
    pack.settings.allowGroupJoinForm
  const needsManageRoster =
    (isMember || staffCanManage) &&
    activeTab === 'members' &&
    (canEditGroupSettings || canRemove || canRecruit || perms.canSetRank)
  const loadRoster = (shell.showMembersList && activeTab === 'members') || needsManageRoster
  const tabFlags = socialPublicNavFlags(pack.settings)
  const showHeader = groupWallShowsHeader(pack.settings)

  const pageSize = pack.settings.feedPageSize
  const wallCursor = readFeedCursor(query.before, query.beforeId)
  const [wallPosts, ranks, documents, members, pendingRequests, albums] = await Promise.all([
    shell.showWall && activeTab === 'wall'
      ? listGroupWallPosts(group.id, {
          limit: pageSize,
          cursor: wallCursor,
          viewerUserId: userId || null,
          isGroupMember: isMember,
          isGroupModerator,
          canManagePosts: staffCanManage,
        })
      : Promise.resolve([]),
    (isMember || staffCanManage) &&
    teamTools &&
    (activeTab === 'members' || activeTab === 'wall')
      ? listGroupRanks(group.id)
      : Promise.resolve([]),
    isMember && teamTools && activeTab === 'members'
      ? listGroupDocuments(group.id)
      : Promise.resolve([]),
    loadRoster ? listActiveGroupMembers(group.id) : Promise.resolve([]),
    canReviewJoinRequests && activeTab === 'members'
      ? listRequestedGroupMembers(group.id)
      : Promise.resolve([]),
    isMember && activeTab === 'wall'
      ? listAlbumsForOwner('group', group.id)
      : Promise.resolve([]),
  ])
  const canCreateAlbum =
    staffCanManage ||
    actorMayCreateGroupAlbum({
      categoryKind: category?.kind ?? null,
      rankCount: ranks.length,
      membership,
      rank: actorRank,
    })
  const posts = await filterWallPostsForViewer(userId || null, wallPosts, {
    isGroupMember: isMember,
    isGroupModerator,
    canManagePosts: staffCanManage,
  })
  const authorPersonas = await getPersonas(
    posts.map((p) => p.authorUserId),
    viewer,
  )
  const memberPersonas =
    shell.showMembersList && activeTab === 'members'
      ? await getPersonas(
          members.map((m) => m.userId),
          viewer,
        )
      : new Map()
  const items = posts.map((post) => ({
    post,
    author: authorPersonas.get(post.authorUserId) ?? null,
  }))
  const olderHref = feedOlderHref(groupPath, posts.at(-1), pageSize, posts.length, {
    tab: 'wall',
  })
  const itemsByAlbum = new Map(
    await Promise.all(
      albums.map(async (album) => [album.id, await listAlbumItems(album.id)] as const),
    ),
  )

  const joinBlock = !userId ? (
    <p className="sf-social-entity-join-copy">
      <Link className="sf-social-cta" href={loginHref}>
        Sign in
      </Link>
      {registerHref ? (
        <>
          {' · '}
          <Link className="sf-social-cta" href={registerHref}>
            Register
          </Link>
        </>
      ) : null}{' '}
      to join this group.
    </p>
  ) : !isMember && liveGroup ? (
    <section className="sf-social-group-join" aria-label="Join group">
      {membership?.status === 'invited' ? (
        <div className="sf-social-control-row">
          <AcceptGroupInviteButton groupId={group.id} />
          <DeclineGroupInviteButton groupId={group.id} />
        </div>
      ) : membership?.status === 'requested' ? (
        <p className="layout-muted">{t('joinRequestPending')}</p>
      ) : group.visibility === 'invite' ? null : (
        <>
          {group.visibility === 'closed' && group.formDefinitionId ? (
            <GroupJoinIntake
              groupId={group.id}
              formDefinitionId={group.formDefinitionId}
            />
          ) : null}
          <JoinGroupButton groupId={group.id} visibility={group.visibility} />
        </>
      )}
      <p className="layout-muted">Wall posts are visible to members only.</p>
    </section>
  ) : null

  const canLeaveGroup =
    isMember && liveGroup && membership?.role !== 'owner' && group.ownerUserId !== userId

  return (
    <div className="sf-social-feed-page sf-social-entity-page sf-social-group-page">
      <FeedTabs locale={locale} active="groups" {...tabFlags} />
      <div className="sf-social-feed-column">
        {showHeader ? (
          <SocialGroupHeader
            locale={locale}
            group={group}
            categoryName={category?.name ?? null}
            memberCount={memberCount}
            canEditCover={canEditCover}
            coverSrc={shell.coverSrc}
            coverFrame={shell.coverFrame}
          />
        ) : null}

        {showHeader ? (
          <SocialEntityTabs
            baseHref={groupPath}
            active={activeTab}
            showCalendar={eventsEnabled}
          />
        ) : null}

        {canLeaveGroup ? <LeaveGroupButton groupId={group.id} /> : null}

        <EntityReportControl
          kind="group"
          targetId={group.id}
          ownerUserId={group.ownerUserId}
          viewerUserId={userId}
        />

        {activeTab === 'about' ? (
          <section className="sf-social-entity-about" aria-label="About">
            {group.description ? (
              <p className="sf-social-entity-description">{group.description}</p>
            ) : (
              <p className="layout-muted">No description yet.</p>
            )}
            {joinBlock}
          </section>
        ) : null}

        {activeTab === 'members' ? (
          <div className="sf-social-entity-members-pane">
            {canReviewJoinRequests ? (
              <section
                className="sf-social-group-pending-joins"
                aria-label={t('pendingJoinRequests')}
              >
                <h2 className="sf-social-section-heading">{t('pendingJoinRequests')}</h2>
                <PendingJoinRequestsList groupId={group.id} requests={pendingRequests} />
              </section>
            ) : null}

            {shell.showMembersList ? (
              <GroupMembersRoster
                members={members}
                personas={memberPersonas}
                locale={locale}
                ranks={ranks}
                founderLabel={t('groupFounderLabel')}
              />
            ) : (
              <p className="layout-muted">Members are visible to group members only.</p>
            )}

            {(isMember || staffCanManage) && canRecruit ? (
              <section className="sf-social-group-invite" aria-label="Invite member">
                <h2 className="sf-social-section-heading">Invite</h2>
                <InviteToGroupForm groupId={group.id} />
              </section>
            ) : null}

            {(isMember || staffCanManage) &&
            (canEditGroupSettings || canRemove || perms.canSetRank || teamTools) ? (
              <section
                className="sf-social-group-tools"
                aria-label={t('groupToolsAria')}
              >
                <h2 className="sf-social-section-heading">{t('groupToolsTitle')}</h2>

                {canEditGroupSettings ? (
                  <>
                    <h3 className="sf-social-section-heading">{t('groupToolsSettingsTitle')}</h3>
                    <RenameGroupForm groupId={group.id} name={group.name} />
                    <SetGroupModerationForm
                      groupId={group.id}
                      moderation={group.moderation}
                    />
                    {showJoinFormEditor ? (
                      <SetGroupFormDefinitionForm
                        groupId={group.id}
                        formDefinitionId={group.formDefinitionId}
                      />
                    ) : null}
                  </>
                ) : null}

                {teamTools && (canEditGroupSettings || perms.canSetRank) ? (
                  <>
                    <h3 className="sf-social-section-heading">{t('groupToolsRanksTitle')}</h3>
                    {canEditGroupSettings
                      ? ranks.map((rank) => (
                          <EditGroupRankForm
                            key={rank.id}
                            groupId={group.id}
                            rank={rank}
                            ranks={ranks}
                          />
                        ))
                      : null}
                    {canEditGroupSettings ? (
                      <CreateGroupRankForm groupId={group.id} ranks={ranks} />
                    ) : null}
                    <AssignGroupRankForm
                      groupId={group.id}
                      members={members}
                      ranks={ranks}
                      actorUserId={userId}
                      assignableRankIds={actorRank?.assignableRankIds}
                      structural={canEditGroupSettings}
                    />
                    {perms.isOwner || staffCanManage ? (
                      <SetGroupMemberRoleForm groupId={group.id} members={members} />
                    ) : null}
                  </>
                ) : null}

                {canRemove ? (
                  <>
                    <h3 className="sf-social-section-heading">Manage members</h3>
                    <RemoveGroupMemberForm
                      groupId={group.id}
                      members={members}
                      actorUserId={userId}
                    />
                  </>
                ) : null}

                {teamTools && (perms.canManageDocuments || staffCanManage) ? (
                  <>
                    <h3 className="sf-social-section-heading">Documents</h3>
                    <AddGroupDocumentForm groupId={group.id} />
                    <GroupDocumentsList documents={documents} />
                  </>
                ) : documents.length > 0 ? (
                  <>
                    <h3 className="sf-social-section-heading">Documents</h3>
                    <GroupDocumentsList documents={documents} />
                  </>
                ) : null}

                {perms.isOwner || staffCanManage ? (
                  <>
                    <h3 className="sf-social-section-heading">Ownership</h3>
                    <TransferGroupForm
                      groupId={group.id}
                      members={members}
                      ownerUserId={group.ownerUserId}
                    />
                    <DeleteGroupButton groupId={group.id} />
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'calendar' && eventsEnabled && liveGroup ? (
          <HostedEventsPanel
            locale={locale}
            hostKind="group"
            hostId={group.id}
            canManage={(isMember && perms.canManageCalendar) || staffCanManage}
          />
        ) : null}

        {activeTab === 'wall' ? (
          <section className="sf-social-group-wall" aria-label="Group wall">
            {(isMember || staffCanManage) && liveGroup ? (
              <>
                {canPostWall ? <GroupWallComposer groupId={group.id} /> : null}
                <section className="sf-social-group-albums" aria-label="Group albums">
                  <h2 className="sf-social-section-heading">Albums</h2>
                  {canCreateAlbum ? (
                    <CreateAlbumForm ownerType="group" ownerId={group.id} />
                  ) : null}
                  <AlbumList albums={albums} itemsByAlbum={itemsByAlbum} canManage />
                </section>
              </>
            ) : null}
            {shell.showWall ? (
              <>
                <FeedPostList items={items} locale={locale} />
                {olderHref ? (
                  <FeedOlderLink href={olderHref} label={t('feedOlderPosts')} />
                ) : null}
                {(perms.canAnnounce || staffCanManage) &&
                items.some((row) => !row.post.isAnnouncement) ? (
                  <div className="sf-social-announce-list sf-social-control-row">
                    {items
                      .filter((row) => !row.post.isAnnouncement)
                      .map(({ post }) => (
                        <AnnounceGroupPostButton
                          key={post.id}
                          groupId={group.id}
                          postId={post.id}
                        />
                      ))}
                  </div>
                ) : null}
                {(perms.canSetSticky || staffCanManage) &&
                items.some((row) => !row.post.isSticky) ? (
                  <div className="sf-social-sticky-list sf-social-control-row">
                    {items
                      .filter((row) => !row.post.isSticky)
                      .map(({ post }) => (
                        <StickyGroupPostButton
                          key={post.id}
                          groupId={group.id}
                          postId={post.id}
                        />
                      ))}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="layout-muted">Wall posts are visible to members only.</p>
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}
