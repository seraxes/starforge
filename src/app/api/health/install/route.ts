import { NextResponse } from 'next/server'

import { installHealthResponse } from '@/core/health/live'

export const dynamic = 'force-dynamic'

/**
 * Loopback install check on 127.0.0.1:3000.
 * Reports the build id and compiled allowlist ids. Forwarded nginx
 * requests get the public health body and do not get the module list.
 */
export async function GET(request: Request) {
  const result = await installHealthResponse(request.headers)
  return NextResponse.json(result.body, { status: result.status })
}
