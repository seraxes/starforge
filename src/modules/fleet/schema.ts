/**
 * product:fleet tables (sf_fleet_*).
 * Included via drizzle.config schema glob under src/modules.
 *
 * Slice 2: stations, shift types, vehicles, access, managers, own vehicle, shifts.
 * Slice 3: leave, holidays, rental companies, rentals, home-run claims.
 * Cross-pack ids (user, Media, station refs from other packs) are plain text — no FKs.
 */

import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/** Depot catalog. No lat/lng until the live-map slice. */
export const sfFleetStations = pgTable(
  'sf_fleet_stations',
  {
    id: text('id').primaryKey(),
    shortName: text('short_name').notNull().default(''),
    title: text('title').notNull().default(''),
    address: text('address').notNull().default(''),
    published: boolean('published').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_fleet_stations_published_idx').on(table.published),
    index('sf_fleet_stations_sort_idx').on(table.sortOrder),
  ],
)

/** Station contact: dispatcher or supervisor. */
export const sfFleetStationContacts = pgTable(
  'sf_fleet_station_contacts',
  {
    id: text('id').primaryKey(),
    stationId: text('station_id').notNull(),
    /** dispatcher | supervisor */
    role: text('role').notNull(),
    name: text('name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
  },
  (table) => [index('sf_fleet_station_contacts_station_idx').on(table.stationId)],
)

/**
 * Shift type catalog (not constants).
 * Seeds: 3tour / 4tour / express (drivers); 1tour / 2tour / regional / regional_city (manager-only).
 */
export const sfFleetShiftTypes = pgTable(
  'sf_fleet_shift_types',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    label: text('label').notNull().default(''),
    managerOnly: boolean('manager_only').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('sf_fleet_shift_types_key_uidx').on(table.key),
    index('sf_fleet_shift_types_sort_idx').on(table.sortOrder),
  ],
)

/** Fleet car. Phone / fuel card store label + last four digits only. */
export const sfFleetVehicles = pgTable(
  'sf_fleet_vehicles',
  {
    id: text('id').primaryKey(),
    stationId: text('station_id').notNull(),
    plate: text('plate').notNull().default(''),
    make: text('make').notNull().default(''),
    model: text('model').notNull().default(''),
    vin: text('vin').notNull().default(''),
    releaseDate: text('release_date').notNull().default(''),
    notes: text('notes').notNull().default(''),
    /** available | service | unavailable */
    status: text('status').notNull().default('available'),
    phoneLabel: text('phone_label').notNull().default(''),
    phoneLastFour: text('phone_last_four').notNull().default(''),
    fuelCardLabel: text('fuel_card_label').notNull().default(''),
    fuelCardLastFour: text('fuel_card_last_four').notNull().default(''),
    /** Media id until Documents. */
    registrationMediaId: text('registration_media_id').notNull().default(''),
    /** Media id until Documents. */
    insuranceMediaId: text('insurance_media_id').notNull().default(''),
    coordinatorUserId: text('coordinator_user_id').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('sf_fleet_vehicles_station_idx').on(table.stationId),
    index('sf_fleet_vehicles_status_idx').on(table.status),
    index('sf_fleet_vehicles_plate_idx').on(table.plate),
  ],
)

/** Who may book a fleet car: priority or secondary. */
export const sfFleetVehicleAccess = pgTable(
  'sf_fleet_vehicle_access',
  {
    id: text('id').primaryKey(),
    vehicleId: text('vehicle_id').notNull(),
    userId: text('user_id').notNull(),
    /** priority | secondary */
    access: text('access').notNull(),
  },
  (table) => [
    uniqueIndex('sf_fleet_vehicle_access_vehicle_user_uidx').on(
      table.vehicleId,
      table.userId,
    ),
    index('sf_fleet_vehicle_access_user_idx').on(table.userId),
  ],
)

/** Linked managers on a fleet car. */
export const sfFleetVehicleManagers = pgTable(
  'sf_fleet_vehicle_managers',
  {
    id: text('id').primaryKey(),
    vehicleId: text('vehicle_id').notNull(),
    userId: text('user_id').notNull().default(''),
    name: text('name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
  },
  (table) => [index('sf_fleet_vehicle_managers_vehicle_idx').on(table.vehicleId)],
)

/**
 * Own vehicle singleton — not a fleet car.
 * Booking uses an empty vehicle id on the shift.
 */
export const sfFleetOwnVehicle = pgTable('sf_fleet_own_vehicle', {
  id: text('id').primaryKey(),
  coordinatorUserId: text('coordinator_user_id').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

export const sfFleetOwnVehicleManagers = pgTable(
  'sf_fleet_own_vehicle_managers',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().default(''),
    name: text('name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
  },
  (table) => [index('sf_fleet_own_vehicle_managers_user_idx').on(table.userId)],
)

/**
 * One day × one vehicle × one driver.
 * Own-vehicle bookings store an empty vehicle_id.
 */
export const sfFleetShifts = pgTable(
  'sf_fleet_shifts',
  {
    id: text('id').primaryKey(),
    /** YYYY-MM-DD */
    date: text('date').notNull(),
    /** Empty for own vehicle. */
    vehicleId: text('vehicle_id').notNull().default(''),
    stationId: text('station_id').notNull(),
    driverUserId: text('driver_user_id').notNull(),
    shiftTypeKey: text('shift_type_key').notNull(),
    /**
     * pending_approval | sent | accepted | accepted_changed |
     * accepted_changed_params | accepted_no_tour | awaiting_transfer |
     * rejected | cancelled | completed
     */
    status: text('status').notNull(),
    /** priority | secondary */
    access: text('access').notNull(),
    requestedStart: text('requested_start').notNull(),
    confirmedStart: text('confirmed_start').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    createdBy: text('created_by').notNull().default(''),
  },
  (table) => [
    index('sf_fleet_shifts_date_vehicle_idx').on(table.date, table.vehicleId),
    index('sf_fleet_shifts_date_driver_idx').on(table.date, table.driverUserId),
    index('sf_fleet_shifts_status_idx').on(table.status),
    index('sf_fleet_shifts_station_idx').on(table.stationId),
  ],
)

/** Leave day — user id + date. No status. Blocks a new occupying booking. */
export const sfFleetLeave = pgTable(
  'sf_fleet_leave',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD */
    date: text('date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sf_fleet_leave_user_date_uidx').on(table.userId, table.date),
    index('sf_fleet_leave_date_idx').on(table.date),
  ],
)

/**
 * Holiday calendar row.
 * kind annual → month + day (repeats every year).
 * kind once → once_date YYYY-MM-DD.
 * kind easter → easter_offset from Easter Sunday.
 */
export const sfFleetHolidays = pgTable(
  'sf_fleet_holidays',
  {
    id: text('id').primaryKey(),
    /** annual | once | easter */
    kind: text('kind').notNull(),
    /** 1–12 for annual; 0 otherwise. */
    month: integer('month').notNull().default(0),
    /** 1–31 for annual; 0 otherwise. */
    day: integer('day').notNull().default(0),
    /** YYYY-MM-DD for once; empty otherwise. */
    onceDate: text('once_date').notNull().default(''),
    /** Integer offset from Easter Sunday for easter; 0 when unused. */
    easterOffset: integer('easter_offset').notNull().default(0),
    label: text('label').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('sf_fleet_holidays_kind_idx').on(table.kind)],
)

/** Company that rents a fleet car for a day. */
export const sfFleetRentalCompanies = pgTable(
  'sf_fleet_rental_companies',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    published: boolean('published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('sf_fleet_rental_companies_published_idx').on(table.published)],
)

/** Rental cell — vehicle + date. Blocks booking. Empty vehicle id is not a rental. */
export const sfFleetRentals = pgTable(
  'sf_fleet_rentals',
  {
    id: text('id').primaryKey(),
    vehicleId: text('vehicle_id').notNull(),
    companyId: text('company_id').notNull(),
    /** YYYY-MM-DD */
    date: text('date').notNull(),
    label: text('label').notNull().default(''),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sf_fleet_rentals_vehicle_date_uidx').on(table.vehicleId, table.date),
    index('sf_fleet_rentals_date_idx').on(table.date),
    index('sf_fleet_rentals_company_idx').on(table.companyId),
  ],
)

/**
 * Home-run claim — one per shift.
 * Money figure stays on the claim until Ledger. No payment post.
 */
export const sfFleetHomeRunClaims = pgTable(
  'sf_fleet_home_run_claims',
  {
    id: text('id').primaryKey(),
    shiftId: text('shift_id').notNull(),
    tookUserId: text('took_user_id').notNull(),
    returnUserId: text('return_user_id').notNull(),
    /** YYYY-MM-DD */
    returnDate: text('return_date').notNull(),
    leg1Km: integer('leg1_km').notNull().default(0),
    leg1FreeKm: integer('leg1_free_km').notNull().default(0),
    leg1Rate: integer('leg1_rate').notNull().default(120),
    leg1Amount: integer('leg1_amount').notNull().default(0),
    leg2Km: integer('leg2_km').notNull().default(0),
    leg2FreeKm: integer('leg2_free_km').notNull().default(0),
    leg2Rate: integer('leg2_rate').notNull().default(120),
    leg2Amount: integer('leg2_amount').notNull().default(0),
    /** pending | approved | denied */
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('sf_fleet_home_run_claims_shift_uidx').on(table.shiftId),
    index('sf_fleet_home_run_claims_status_idx').on(table.status),
  ],
)
