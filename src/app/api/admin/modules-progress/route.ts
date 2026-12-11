import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { NextResponse } from 'next/server'

import { recordAdminAudit } from '@/core/audit'
import { getAdminSession } from '@/core/auth/admin-session'
import { userIsAppAdmin } from '@/core/auth/admin'
import { applyModulesTaskProgressAudit } from '@/core/modules/modules-admin/task-progress-audit'
import {
  parseModulesTaskProgress,
  type ModulesTaskProgress,
} from '@/core/modules/modules-admin/task-progress'

export const dynamic = 'force-dynamic'

function modulesTaskProgressPath(): string {
  return path.join(process.cwd(), '.starforge', 'modules-progress.json')
}

function markModulesTaskProgressAudited(progress: ModulesTaskProgress): void {
  const filePath = modulesTaskProgressPath()
  const next: ModulesTaskProgress = {
    ...progress,
    audited: true,
    at: new Date().toISOString(),
  }
  writeFileSync(filePath, `${JSON.stringify(next)}\n`, 'utf8')
}

/**
 * Plain GET for Modules progress. Survives Core Update exchange when the
 * old page’s Server Action ids are dead — fetch still works once Next is up.
 */
export async function GET() {
  const session = await getAdminSession()
  const user = session?.user
  if (!user || !userIsAppAdmin(user)) {
    return NextResponse.json({ error: 'App admin required.' }, { status: 401 })
  }
  const userId = String(user.id ?? '').trim()
  if (!userId) {
    return NextResponse.json({ error: 'App admin required.' }, { status: 401 })
  }

  const filePath = modulesTaskProgressPath()
  try {
    if (!existsSync(filePath)) {
      return new NextResponse(null, { status: 204 })
    }
    const progress = parseModulesTaskProgress(readFileSync(filePath, 'utf8'))
    if (!progress) {
      return new NextResponse(null, { status: 204 })
    }
    const audited = await applyModulesTaskProgressAudit({
      progress,
      userId,
      record: recordAdminAudit,
      markAudited: markModulesTaskProgressAudited,
    })
    return NextResponse.json(audited.progress, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch {
    return NextResponse.json({ error: 'Progress unreadable.' }, { status: 500 })
  }
}
