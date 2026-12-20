/**
 * After migrate: mark Chat member files private and rewrite their URLs.
 * Safe to run more than once. A storage miss is logged and does not fail migrate
 * when the database row is already private.
 */
import 'dotenv/config'

import { privatizePrivateMemberMedia } from '../src/core/media/privatize-member-media.ts'

const result = await privatizePrivateMemberMedia()
console.log(`Privatized ${result.updated} Chat media row(s).`)
