/** Skip self, host-conversation synthetic authors, and pairs that fail canInteract. */
export function decideSocialNotify(input: {
  actorUserId: string
  userId: string
  canInteract: boolean
}): boolean {
  const actor = input.actorUserId.trim()
  const userId = input.userId.trim()
  if (!actor || !userId || actor === userId) return false
  if (userId.startsWith('host:')) return false
  return input.canInteract
}
