export interface PendingChanges {
  hasChanges(): boolean
  save(): Promise<void>
  discard(): void | Promise<void>
}

export type ChangeDecision = 'save' | 'discard' | 'stay'

export async function resolvePendingChanges(changes: PendingChanges, decision: ChangeDecision) {
  if (decision === 'stay') return false
  if (!changes.hasChanges()) return true
  if (decision === 'save') await changes.save()
  else await changes.discard()
  // An edit made while save was in flight needs a new decision.
  return !changes.hasChanges()
}
