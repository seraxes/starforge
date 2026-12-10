import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Profiles imports the Maps client door even when Maps is not installed.
 * Turbopack does not apply a package-subpath alias reliably, so the door is a
 * real file written before dev and before build. Installing Maps and starting
 * the next build rewrites it to the package.
 */
export function mapsClientDoorSource(packageInstalled: boolean): string {
  if (packageInstalled) {
    return `export {
  MapView,
  type MapViewProps,
  VenueLocationMap,
  type VenueLocationMapProps,
} from '@seraxes/module-maps/api'
`
  }
  return `export {
  MapView,
  type MapViewProps,
  VenueLocationMap,
  type VenueLocationMapProps,
} from './optional-client-stub'
`
}

export function mapsPackageInstalled(rootDir: string): boolean {
  return existsSync(
    path.join(rootDir, 'node_modules', '@seraxes', 'module-maps', 'package.json'),
  )
}

export function syncMapsClientDoor(rootDir: string): void {
  const target = path.join(rootDir, 'src', 'modules', 'maps', 'client-door.ts')
  const next = mapsClientDoorSource(mapsPackageInstalled(rootDir))
  const current = existsSync(target) ? readFileSync(target, 'utf8') : ''
  if (current !== next) writeFileSync(target, next)
}
