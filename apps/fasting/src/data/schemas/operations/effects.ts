import { refKey, type EntityId, type EntityType } from './common'
import type { CoreStaging, HealthStaging, KitchenStaging } from './staging'

type Stage = CoreStaging | HealthStaging | KitchenStaging
type Effect = {
  entityType: EntityType
  entityId: EntityId
  action: 'create' | 'update'
  previousRevision: number | null
  resultingRevision: number
}

export function expectedEffects(staging: Stage) {
  const effects: Effect[] = []
  for (const change of staging.payload) {
    effects.push({
      entityType: change.entityType, entityId: change.entityId, action: change.action,
      previousRevision: change.expectedRevision, resultingRevision: change.record.revision,
    })
    if (change.entityType === 'consent' && change.eventId) {
      effects.push({
        entityType: 'consent_event', entityId: change.eventId, action: 'create', previousRevision: null, resultingRevision: 1,
      })
    }
  }
  return effects
}

export function matchesEffects(staging: Stage, actual: readonly Effect[]) {
  const expected = new Map(expectedEffects(staging).map(effect => [refKey(effect), effect]))
  return actual.length === expected.size && actual.every(effect => {
    const key = refKey(effect)
    const match = expected.get(key)
    expected.delete(key)
    return match?.action === effect.action && match.previousRevision === effect.previousRevision
      && match.resultingRevision === effect.resultingRevision
  })
}
