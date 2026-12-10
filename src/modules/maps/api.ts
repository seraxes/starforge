/**
 * product:maps client door.
 *
 *   import { MapView, VenueLocationMap } from '@/modules/maps/api'
 *   import { EventLiveMap } from '@/modules/maps'
 *
 * `client-door.ts` is written by `syncMapsClientDoor` when Next loads config.
 * It re-exports the package when Maps is installed, and the local stub when
 * it is not. This file does not import `./api.server` or `./index`.
 */

export {
  MapView,
  type MapViewProps,
  VenueLocationMap,
  type VenueLocationMapProps,
} from './client-door'

