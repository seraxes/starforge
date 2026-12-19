import 'server-only'

import { notFound, redirect } from 'next/navigation'

import { ensureDefaultUserGroupsSeeded, listUserGroupOptions } from '@/core/acl'
import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { hasCollectCapability } from '@/modules/payments/api'
import { isRichEditorEnabled } from '@/modules/rich-editor/api.server'

import { categoryAllowsViewer, listEventCategories, orderEventCategoriesTree } from '../categories'
import { listEventParties } from '../parties'
import { decidePublicPaymentsSection } from '../public-manage'
import { listEventRegistrationFormOptions } from '../registration-form'
import { findSeriesPattern, listEventsInSeries } from '../store'
import {
  countRegisteredGuestsForTier,
  listTicketTiersForEvent,
} from '../tiers'
import {
  listOrganizerIdsManagedBy,
  listStandingManagerIds,
  viewerHasEventsManage,
  viewerIsEventsStaff,
  viewerMayAssignStandingManagers,
  viewerMayCreateEvent,
  viewerMayCreateOrganizerPlace,
} from '../edit-access-server'
import { decideViewerMayOpenManageDesk } from '../public-manage'
import { eventsAiDraftAvailable } from '../ai-draft'
import { loadEventsModuleSettings } from '../settings'
import {
  listEventPickerVenues,
  listEventsViewerMayManage,
  viewerOrganizesAnyEvent,
} from '../store'

export async function loadPublicManageContext(
  localeParam: string,
  loginNext: string,
) {
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  const [settings, session, viewer] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    getAccessViewer(),
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.events)) notFound()
  if (!session?.user?.id) {
    redirect(`/login?next=${encodeURIComponent(loginNext)}`)
  }

  const [
    isStaff,
    hasEventsManage,
    canCreate,
    canManagePlaces,
    managedOrganizerIds,
    organizesAnyEvent,
    moduleSettings,
  ] = await Promise.all([
    viewerIsEventsStaff(viewer),
    viewerHasEventsManage(viewer),
    viewerMayCreateEvent(viewer),
    viewerMayCreateOrganizerPlace(viewer),
    listOrganizerIdsManagedBy(viewer.userId || ''),
    viewerOrganizesAnyEvent(viewer),
    loadEventsModuleSettings(),
  ])

  const mayOpen = decideViewerMayOpenManageDesk({
    isStaff,
    hasEventsManage,
    isStandingManager: managedOrganizerIds.length > 0,
    organizesAnyEvent,
  })

  return {
    locale,
    settings,
    viewer,
    isStaff,
    hasEventsManage,
    canCreate,
    canManagePlaces,
    mayOpen,
    managedOrganizerIds,
    defaultTimezone: moduleSettings.settings.defaultTimezone,
    richEditorEnabled: isRichEditorEnabled(settings),
    aiDraftEnabled: await eventsAiDraftAvailable(),
    profilesOn: isCatalogModuleEnabled(settings, MODULE_IDS.profiles),
    subscriptionsOn: isCatalogModuleEnabled(settings, MODULE_IDS.subscriptions),
  }
}

export async function loadPublicBasicFormOptions(organizerUserId = '') {
  const viewer = await getAccessViewer()
  const [venues, categories] = await Promise.all([
    listEventPickerVenues(viewer, organizerUserId),
    listEventCategories(),
  ])
  const visible = categories.filter((category) =>
    categoryAllowsViewer(category.id, category, viewer),
  )
  return {
    venues: venues.map((venue) => ({ id: venue.id, name: venue.name })),
    categories: orderEventCategoriesTree(visible).map((category) => ({
      id: category.id,
      label:
        category.depth > 0
          ? `${'—'.repeat(category.depth)} ${category.title}`
          : category.title,
    })),
  }
}

export async function loadPublicManageFormOptions(input: {
  isStaff: boolean
  organizerUserId: string
}) {
  const basic = await loadPublicBasicFormOptions(input.organizerUserId)
  await ensureDefaultUserGroupsSeeded()
  const [groups, forms, parties] = await Promise.all([
    listUserGroupOptions(),
    listEventRegistrationFormOptions(),
    listEventParties(),
  ])
  const organizerUserId = input.organizerUserId.trim()
  const organizerHasCollect = organizerUserId
    ? await hasCollectCapability(organizerUserId)
    : false
  return {
    ...basic,
    groups,
    forms,
    parties: parties.map((party) => ({
      id: party.id,
      label: `${party.name} (${party.kind})`,
    })),
    paymentsAllowed: decidePublicPaymentsSection({
      isStaff: input.isStaff,
      organizerHasCollect,
    }),
    merchantUserId: organizerUserId,
  }
}

export async function loadPublicEventSeriesMeta(event: {
  id: string
  seriesId: string
  seriesPattern: Awaited<ReturnType<typeof findSeriesPattern>>
}) {
  const seriesId = (event.seriesId || '').trim()
  if (!seriesId) {
    return { seriesPattern: null, seriesDateCount: 0 }
  }
  const [siblings, pattern] = await Promise.all([
    listEventsInSeries(seriesId),
    event.seriesPattern
      ? Promise.resolve(event.seriesPattern)
      : findSeriesPattern(seriesId),
  ])
  return { seriesPattern: pattern, seriesDateCount: siblings.length }
}

export async function loadPublicEventTiers(eventId: string) {
  const tiers = await listTicketTiersForEvent(eventId)
  return Promise.all(
    tiers.map(async (tier) => ({
      id: tier.id,
      eventId: tier.eventId,
      title: tier.title,
      shortDescription: tier.shortDescription,
      description: tier.description,
      kind: tier.kind,
      capacity: tier.capacity,
      maxPerBooking: tier.maxPerBooking,
      price: tier.price,
      memberPrice: tier.memberPrice,
      groupPrices: tier.groupPrices,
      priceModifier: tier.priceModifier,
      priceModifierMode: tier.priceModifierMode,
      priceLabel: tier.priceLabel,
      sortOrder: tier.sortOrder,
      occupied: await countRegisteredGuestsForTier(tier.eventId, tier.id),
    })),
  )
}

export async function loadManageableEvents() {
  const viewer = await getAccessViewer()
  return listEventsViewerMayManage(viewer)
}

export function publicManageHref(locale: string, path: string): string {
  const [pathname, search] = path.split('?')
  const href = withLocalePrefix(
    pathname || '/',
    locale as Parameters<typeof withLocalePrefix>[1],
  )
  return search ? `${href}?${search}` : href
}

export { listStandingManagerIds, viewerMayAssignStandingManagers }
