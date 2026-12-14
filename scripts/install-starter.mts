/**
 * Base-install starter. One logo, one welcome page, one primary menu item.
 * Not `npm run seed`: no demo users and no production-seed flag.
 *
 * Usage (after db:migrate, env present):
 *   npm run starter
 */
import 'dotenv/config'

import { ensureBaseStarter } from '../src/core/starter/ensure.ts'

async function main() {
  const result = await ensureBaseStarter()
  if (result.action === 'skip') {
    console.log(`Base starter skipped (${result.reason}).`)
    return
  }
  if (result.wrotePage || result.wroteMenu) {
    console.log(
      `Base starter applied (${result.reason}). page=${result.wrotePage} menu=${result.wroteMenu}`,
    )
    return
  }
  console.log(`Base starter marked applied (${result.reason}).`)
}

main()
  .then(() => {
    // Redis stays connected, so the event loop would never drain and the
    // installer would wait on this step forever.
    process.exit(0)
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
