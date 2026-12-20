/**
 * Chat document sniff for the Media ingest door.
 * PDF and plain text only. Chat does not ship this sniffer.
 * Client-safe: no Payload, no `server-only`.
 */

/** Same ceiling as Forms (`FORM_FILE_HARD_MAX_BYTES`) and Next `serverActions.bodySizeLimit`. */
export const CHAT_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024

export const CHAT_DOCUMENT_MIMES = ['application/pdf', 'text/plain'] as const

export type ChatDocumentMime = (typeof CHAT_DOCUMENT_MIMES)[number]

const BLOCKED_EXT = new Set(['.doc', '.docx', '.svg', '.svgz'])
const BLOCKED_MIME = new Set([
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/svg+xml',
  'image/svg',
])

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] // %PDF
const ZIP_MAGIC = [0x50, 0x4b] // PK — DOCX and other Office Open XML
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0] // DOC
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47]
const JPEG_MAGIC = [0xff, 0xd8, 0xff]
const GIF_MAGIC = [0x47, 0x49, 0x46, 0x38]
const WEBP_RIFF = [0x52, 0x49, 0x46, 0x46]

function fileExt(fileName: string): string {
  const name = (fileName || '').toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot) : ''
}

function startsWith(bytes: Uint8Array, magic: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + magic.length) return false
  return magic.every((value, index) => bytes[offset + index] === value)
}

function pdfOffset(bytes: Uint8Array): number {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return 3
  }
  return 0
}

export function pdfBytesMatch(bytes: Uint8Array): boolean {
  return startsWith(bytes, PDF_MAGIC, pdfOffset(bytes))
}

function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.slice(0, 256))
    .trim()
    .toLowerCase()
  if (head.startsWith('<svg')) return true
  if (
    (head.startsWith('<?xml') || head.startsWith('<!doctype')) &&
    head.includes('<svg')
  ) {
    return true
  }
  return false
}

function looksLikeRaster(bytes: Uint8Array): boolean {
  if (startsWith(bytes, PNG_MAGIC)) return true
  if (startsWith(bytes, JPEG_MAGIC)) return true
  if (startsWith(bytes, GIF_MAGIC)) return true
  if (startsWith(bytes, WEBP_RIFF) && bytes.length >= 12) {
    return (
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
  }
  return false
}

function isPlainTextBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false
  if (pdfBytesMatch(bytes)) return false
  if (startsWith(bytes, ZIP_MAGIC)) return false
  if (startsWith(bytes, OLE_MAGIC)) return false
  if (looksLikeSvg(bytes) || looksLikeRaster(bytes)) return false
  const sample = bytes.subarray(0, Math.min(bytes.length, 8192))
  if (sample.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return false
  }
  return true
}

/** Sniff PDF or plain text from magic bytes. Other types return null. */
export function sniffChatDocumentMime(bytes: Uint8Array): ChatDocumentMime | null {
  if (pdfBytesMatch(bytes)) return 'application/pdf'
  if (isPlainTextBytes(bytes)) return 'text/plain'
  return null
}

function clientMimeAgrees(clientMime: string, sniffed: ChatDocumentMime): boolean {
  const mime = clientMime.trim().toLowerCase()
  if (!mime || mime === 'application/octet-stream') return true
  return mime === sniffed
}

function nameAgrees(fileName: string, sniffed: ChatDocumentMime): boolean {
  const ext = fileExt(fileName)
  if (!ext) return true
  if (sniffed === 'application/pdf') return ext === '.pdf'
  return ext === '.txt'
}

/**
 * Decide whether a Chat document upload may be stored.
 * A refused file must not write.
 */
export function decideChatDocumentUpload(input: {
  mime: string
  name: string
  bytes: Uint8Array
  size?: number
}): { ok: true; mime: ChatDocumentMime } | { ok: false } {
  const name = (input.name || '').trim()
  const mime = (input.mime || '').trim().toLowerCase()
  const size = input.size ?? input.bytes.length
  if (!name || size <= 0 || input.bytes.length <= 0) return { ok: false }
  if (size > CHAT_DOCUMENT_MAX_BYTES || input.bytes.length > CHAT_DOCUMENT_MAX_BYTES) {
    return { ok: false }
  }
  const ext = fileExt(name)
  if (BLOCKED_EXT.has(ext) || BLOCKED_MIME.has(mime)) return { ok: false }
  if (ext === '.pdf' && !pdfBytesMatch(input.bytes)) return { ok: false }

  const sniffed = sniffChatDocumentMime(input.bytes)
  if (!sniffed) return { ok: false }
  if (!clientMimeAgrees(mime, sniffed)) return { ok: false }
  if (!nameAgrees(name, sniffed)) return { ok: false }
  return { ok: true, mime: sniffed }
}

export function isChatDocumentMime(mime: string): boolean {
  return (CHAT_DOCUMENT_MIMES as readonly string[]).includes((mime || '').trim().toLowerCase())
}

/** Safe `Content-Disposition` for a bound or draft chat document. */
export function chatDocumentContentDisposition(filename: string): string {
  const safe =
    (filename || 'download').replace(/["\\\r\n]/g, '_').slice(0, 180) || 'download'
  return `attachment; filename="${safe}"`
}
