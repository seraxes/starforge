/**
 * Media privacy helpers (client-safe).
 * Form respondent attachments use folder=forms + private=true.
 * Member uploads in a private context (Chat `chat-draft`) are private objects
 * too. Their serve gate is the owning pack, never the public bucket or the
 * admin library.
 */

export function isPrivateFormMedia(doc: {
  folder?: string | null
  private?: boolean | null
}): boolean {
  if (doc.private === true) return true
  return (doc.folder ?? '') === 'forms'
}

/**
 * Member upload contexts stored as private objects and kept out of staff libraries.
 * `chat-draft` is unbound. Bind rewrites the owner row to `chat-bound`.
 */
export const PRIVATE_MEMBER_MEDIA_CONTEXTS = ['chat-draft', 'chat-bound'] as const

export function isPrivateMemberMediaContext(context: string | null | undefined): boolean {
  const value = (context ?? '').trim().toLowerCase()
  return (PRIVATE_MEMBER_MEDIA_CONTEXTS as readonly string[]).includes(value)
}
