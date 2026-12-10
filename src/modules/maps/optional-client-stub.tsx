'use client'

import type { MapClientConfig, MapMarker } from '@/core/maps/types'

/**
 * Stand-in for `@seraxes/module-maps/api` when that package is not installed.
 * Next aliases the package here so Profiles (and any other optional caller)
 * can build. Installing Maps and rebuilding uses the real components.
 */

export type MapViewProps = {
  markers: MapMarker[]
  clientConfig: MapClientConfig
  center?: { lat: number; lng: number }
  zoom?: number
  height?: string
  className?: string
}

export type VenueLocationMapProps = {
  clientConfig: MapClientConfig
  latitude: number | null
  longitude: number | null
  onPick: (lat: number, lng: number) => void
  height?: string
  className?: string
  disabled?: boolean
}

export function MapView(_props: MapViewProps) {
  return null
}

export function VenueLocationMap(_props: VenueLocationMapProps) {
  return null
}
