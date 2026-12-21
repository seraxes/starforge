import { NextResponse } from 'next/server'

import { getAppSession } from '@/core/auth/session'
import { loadModuleDoor } from '@/generated/module-registry.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

type MemberVideoDoor = {
  ingestMemberVideoUpload?: (input: {
    userId: string
    banned?: boolean | null
    file: File
    context?: unknown
    alt?: string
  }) => Promise<
    | {
        ok: true
        id: string
        mimeType: string
        durationMs: number
        media: unknown
      }
    | { ok: false; status: number; error: string }
  >
}

/**
 * Member video upload. Dedicated route so a clip does not ride the 12 MB
 * image Server Action. Guests write nothing.
 */
export async function POST(req: Request) {
  const session = await getAppSession()
  const user = session?.user as { id?: string; banned?: boolean | null } | undefined
  if (!user?.id) {
    return NextResponse.json({ error: 'Sign in to upload videos.' }, { status: 401 })
  }

  const door = (await loadModuleDoor('media-api-server')) as MemberVideoDoor | null
  const ingest = door?.ingestMemberVideoUpload
  if (!ingest) {
    return NextResponse.json(
      { error: 'Video uploads are not available right now.' },
      { status: 503 },
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Choose a video to upload.' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: 'Choose a video to upload.' }, { status: 400 })
  }

  const result = await ingest({
    userId: user.id,
    banned: user.banned,
    file,
    context: formData.get('context'),
    alt: String(formData.get('alt') ?? ''),
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json({
    ok: true,
    id: result.id,
    mimeType: result.mimeType,
    durationMs: result.durationMs,
    ...(result.media ? { media: result.media } : {}),
  })
}
