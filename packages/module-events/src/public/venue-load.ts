import 'server-only'

import { ensureDefaultUserGroupsSeeded, listUserGroupOptions } from '@/core/acl'
import { getMapProvider } from '@/core/maps'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'

import { loadPublicManageContext } from './manage-load'

export async function loadPublicVenueFormChrome(
  localeParam: string,
  loginNext: string,
) {
  const ctx = await loadPublicManageContext(localeParam, loginNext)
  await ensureDefaultUserGroupsSeeded()
  const mapsEnabled = isCatalogModuleEnabled(ctx.settings, MODULE_IDS.maps)
  const [groups, mapClientConfig] = await Promise.all([
    listUserGroupOptions(),
    mapsEnabled
      ? getMapProvider().then((provider) => provider.clientConfig())
      : Promise.resolve(null),
  ])
  return { ctx, groups, mapsEnabled, mapClientConfig }
}
