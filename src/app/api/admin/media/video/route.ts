import { NextResponse } from 'next/server'

import { requireAdminArea } from '@/core/acl/access'
import { revalidatePath } from '@/core/content/defer-revalidate'
import { getMediaStorageInfo } from '@/core/media/storage'
import { ingestAdminVideoUpload, replaceAdminVideoUpload } from '@/core/media/video-ingest'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

/**
 * Admin library video upload and replace. Dedicated route so a clip does not
 * ride the 12 MB image Server Action. Staff: app admin or `admin.media` edit.
 * A posted `id` reruns the V3 pipeline on that library video.
 */
export async function POST(req: Request) {
  const admin = await requireAdminArea('admin.media', 'edit')
  if (!admin?.user) {
    return NextResponse.json(
      { error: 'Sign in with Media access (Users → ACL) or as an app admin.' },
      { status: 401 },
    )
  }

  const storage = getMediaStorageInfo()
  if (!storage.ready) {
    return NextResponse.json(
      { error: storage.detail || 'Media storage is not ready. Use local disk storage.' },
      { status: 503 },
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 })
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const replaceId = String(formData.get('id') ?? '').trim()
  const result = replaceId
    ? await replaceAdminVideoUpload({
        id: replaceId,
        bytes,
        mime: file.type,
        name: file.name,
        size: file.size,
      })
    : await ingestAdminVideoUpload({
        bytes,
        mime: file.type,
        name: file.name,
        size: file.size,
        alt: String(formData.get('alt') ?? ''),
        categoryRaw: String(formData.get('category') ?? ''),
        folderRaw: String(formData.get('folder') ?? ''),
        purpose: String(formData.get('purpose') ?? 'other'),
        tagRaw: String(formData.get('tag') ?? ''),
      })

  if (!result.ok) {
    const status = result.code === 'ffmpeg' ? 503 : 400
    return NextResponse.json({ error: result.error, code: result.code }, { status })
  }

  revalidatePath('/admin/media')
  return NextResponse.json({
    ok: true,
    message: replaceId ? 'File replaced.' : 'Uploaded.',
    id: result.id,
    mimeType: result.mimeType,
    durationMs: result.durationMs,
    ...(result.media ? { media: result.media } : {}),
  })
}
