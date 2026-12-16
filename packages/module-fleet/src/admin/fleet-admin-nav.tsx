import Link from 'next/link'

const TABS = [
  { href: '/admin/fleet/stations', label: 'Stations', key: 'stations' },
  { href: '/admin/fleet/vehicles', label: 'Vehicles', key: 'vehicles' },
  { href: '/admin/fleet/shifts', label: 'Shifts', key: 'shifts' },
  { href: '/admin/fleet/leave', label: 'Leave', key: 'leave' },
  { href: '/admin/fleet/holidays', label: 'Holidays', key: 'holidays' },
  { href: '/admin/fleet/rentals', label: 'Rentals', key: 'rentals' },
  { href: '/admin/fleet/home-run', label: 'Home-run', key: 'home-run' },
] as const

export type FleetAdminTab = (typeof TABS)[number]['key']

export function FleetAdminNav({ current }: { current: FleetAdminTab }) {
  return (
    <nav className="gantry-layouts-nav" aria-label="Fleet">
      <div className="gantry-layouts-nav-tabs">
        {TABS.map((tab) => {
          const active = current === tab.key
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`gantry-layouts-nav-tab${active ? ' is-active' : ''}`}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
