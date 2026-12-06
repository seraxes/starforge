/**
 * product:maps server door.
 *
 * Implementation lives in `@starforge/module-maps`. EventLiveMap stays on
 * `@/modules/maps` — a static re-export here would load the Leaflet client
 * graph for every server-door import.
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
  mapTeamChannel,
  canSubscribeMapChannel,
  listEventCatalog,
  registerEventCatalog,
  registerRoomRosterSeeder,
  seedRoomRosterFromEvent,
  replaceRoomRoster,
} from '@starforge/module-maps/api.server'
export type {
  EventCatalog,
  RoomRosterSeedResult,
  RoomRosterSeeder,
  RosterRow,
  RoomRosterTeam,
} from '@starforge/module-maps/api.server'
