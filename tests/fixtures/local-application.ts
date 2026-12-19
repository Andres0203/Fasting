import { operationSchema } from '../../apps/fasting/src/data/schemas/operations/operation'
import type { HealthStaging, KitchenStaging } from '../../apps/fasting/src/data/schemas/operations/staging'
import { migrationRecords, operationInput, prepareHealthInput, syntheticMetadata } from './migrations'

export {
  applySyntheticHealth, applySyntheticKitchen, verifyLocalHealth, verifyLocalKitchen,
} from '../../apps/fasting/src/data/operations/local-application/application'

export const at = '2026-12-18T08:30:00Z'
export const profileId = operationInput.profileId
export const operationId = operationInput.id
export const foreignProfileId = '44444444-4444-4444-8444-444444444444'
export const goalId = '55555555-5555-4555-8555-555555555555'
export const measurementId = '66666666-6666-4666-8666-666666666666'
const metadata = { ...syntheticMetadata, updatedAt: at }
const stageEnvelope = { operationId, profileId, operationType: operationInput.type, schemaVersion: 1, createdAt: at } as const

export const healthStage: HealthStaging = {
  ...prepareHealthInput,
  ...stageEnvelope,
  payload: [
    { entityType: 'health_profile', entityId: profileId, action: 'create', expectedRevision: null, record: {
      profileId, reportedConditions: null, reportedMedications: null, digestiveTriggers: [], digestiveSymptoms: null,
      eatingDifficulties: null, physicalLimitations: null, usualHungerPeriods: null, hungerFrequency: null,
      sleepQuality: null, notes: 'Sintético', ...metadata,
    } },
    { entityType: 'measurement', entityId: measurementId, action: 'create', expectedRevision: null, record: {
      id: measurementId, profileId, type: 'weight', value: 72, unit: 'kg', measuredAt: at, source: 'manual', ...metadata,
    } },
    { entityType: 'goal', entityId: goalId, action: 'create', expectedRevision: null, record: {
      id: goalId, profileId, type: 'reduce_fat', targetValue: 70, targetUnit: 'kg', status: 'active',
      targetDate: null, priority: 1, ...metadata,
    } },
    { ...prepareHealthInput.payload[0], record: { ...migrationRecords.profile, ...metadata } },
    { entityType: 'fasting_preference', entityId: profileId, action: 'create', expectedRevision: null, record: {
      profileId, mode: 'disabled', fastingMinutes: null, usualStartTime: null, timezone: 'UTC', ...metadata,
    } },
  ],
}

export const kitchenStage: KitchenStaging = {
  ...stageEnvelope, domain: 'kitchen', sourceDrafts: [],
  payload: [{ entityType: 'dietary_preference', entityId: profileId, action: 'create', expectedRevision: null, record: {
    ...migrationRecords.dietary, ...metadata, allergies: ['Ejemplo sintético'], intolerances: null,
  } }],
}

export function localScenario<S extends HealthStaging | KitchenStaging>(stage: S) {
  const intent = {
    targets: stage.payload.map(({ entityType, entityId, action, expectedRevision }) => ({
      entityType, entityId, action, expectedRevision,
    })),
    sourceDrafts: stage.sourceDrafts,
  }
  const operation = operationSchema.parse({
    id: stage.operationId, profileId: stage.profileId, type: stage.operationType, schemaVersion: stage.schemaVersion,
    revision: 1, status: 'running', attemptCount: 0, ownerId: null, leaseExpiresAt: null, fencingToken: 2,
    lastErrorCode: null, completedAt: null, terminationReason: null, coreStaging: null, coreReceipt: null,
    createdAt: at, updatedAt: at,
    steps: { health: 'not_required', kitchen: 'not_required', core: 'not_required', [stage.domain]: 'prepared' },
    intent: { health: null, kitchen: null, core: null, [stage.domain]: intent },
  })
  return { stage, context: { mode: 'synthetic' as const, operation, fencingToken: 2, appliedAt: at } }
}
