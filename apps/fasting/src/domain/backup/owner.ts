// Tells this installation's copies from somebody else's. It is not an account and is never sent to any server.
const key = 'ritmo-owner'

export const ownerId = () => globalThis.localStorage?.getItem(key) ?? null
export const setOwnerId = (id: string) => globalThis.localStorage?.setItem(key, id)

export function ensureOwnerId() {
  const existing = ownerId()
  if (existing) return existing
  const created = crypto.randomUUID()
  setOwnerId(created)
  return created
}
