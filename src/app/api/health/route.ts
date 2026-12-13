import { NextResponse } from 'next/server'

import { publicHealthResponse } from '@/core/health/live'

export const dynamic = 'force-dynamic'

/** Public health. `{ ok, service, database }` — no module list. */
export async function GET() {
  const result = await publicHealthResponse()
  return NextResponse.json(result.body, { status: result.status })
}
