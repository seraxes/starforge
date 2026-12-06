/**
 * product:maps server door (package).
 *
 * Host callers use `@/modules/maps/api.server`. Room read/write, catalog slot,
 * and `replaceRoomRoster`. Does not import client components or Events.
 * EventLiveMap stays on the package / host barrel (not here) so Leaflet CSS
 * does not load into every server-door import.
 */

import 'server-only'

export {
  createTeam,
  findActiveSession,
  findMapRoomById,
  findMembershipForUserInRoom,
  isPositionStale,
  joinMapSession,
  leaveActiveSessionForUser,
  listTeamMemberUserIds,
  listTeamPositions,
  listTeamsForRoom,
  MAP_POSITION_STALE_MS,
  setTeamMembers,
  upsertPosition,
  userIsRoomManager,
} from './store'

export { mapTeamChannel } from './channels'

export { canSubscribeMapChannel } from './realtime-acl'

export {
  listEventCatalog,
  registerEventCatalog,
  registerRoomRosterSeeder,
  seedRoomRosterFromEvent,
  type EventCatalog,
  type RoomRosterSeedResult,
  type RoomRosterSeeder,
  type RosterRow,
} from './event-catalog'

export { replaceRoomRoster, type RoomRosterTeam } from './roster'
