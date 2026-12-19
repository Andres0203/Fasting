import { operationSchema } from '../../apps/fasting/src/data/schemas/operations/operation'
import { coreStagingSchema } from '../../apps/fasting/src/data/schemas/operations/staging'
import { canonicalJson, sha256 } from '../../apps/fasting/src/data/operations/canonical'
import { operationInput, prepareCoreInput, syntheticMetadata } from './migrations'

export { applySyntheticCore, verifyLocalCore } from '../../apps/fasting/src/data/operations/local-application/core-application'

export const coreAt = '2026-12-18T09:00:00Z'
export const coreId = operationInput.id
export const coreProfileId = operationInput.profileId
export const coreRoutine = {
  ...prepareCoreInput.payload[0].record,
  routineType: 'regular' as const,
  usualSleepTime: '22:00', usualWakeTime: '06:00', usualMealCount: 3, updatedAt: coreAt,
}
export const currentState = {
  id: 'app' as const, activeProfileId: coreProfileId, onboardingStatus: 'in_progress' as const,
  onboardingStep: 2 as const, onboardingVersion: 1, ...syntheticMetadata,
}

export function coreFixture(action: 'create' | 'update' = 'create') {
  const update = action === 'update'
  const staging = coreStagingSchema.parse({
    ...prepareCoreInput, createdAt: coreAt,
    payload: [{
      entityType: 'routine_preference', entityId: coreProfileId, action, expectedRevision: update ? 1 : null,
      record: { ...coreRoutine, revision: update ? 2 : 1 },
    }],
  })
  const { entityType, entityId, expectedRevision } = staging.payload[0]
  const operation = operationSchema.parse({
    id: coreId, profileId: coreProfileId, type: 'profile_update', schemaVersion: 1,
    revision: 4, status: 'running', attemptCount: 2, ownerId: null, leaseExpiresAt: null, fencingToken: 2,
    lastErrorCode: 'STORAGE_UNAVAILABLE', completedAt: null, terminationReason: null,
    coreStaging: staging, coreReceipt: null, createdAt: coreAt, updatedAt: coreAt,
    steps: { health: 'not_required', kitchen: 'not_required', core: 'prepared' },
    intent: { health: null, kitchen: null, core: { targets: [{ entityType, entityId, action, expectedRevision }], sourceDrafts: [] } },
  })
  return { operation, context: { mode: 'synthetic' as const, operation, appliedAt: coreAt, fencingToken: 2 } }
}

export async function historicalStateFixture() {
  const baseline = coreFixture().operation
  const staging = coreStagingSchema.parse({
    ...baseline.coreStaging, operationType: 'onboarding_step_save',
    payload: [{
      entityType: 'app_state', entityId: 'app', action: 'update', expectedRevision: 1,
      record: { ...currentState, revision: 2, updatedAt: coreAt },
    }],
  })
  const operation = operationSchema.parse({
    ...baseline, type: 'onboarding_step_save', coreStaging: staging, steps: { ...baseline.steps, core: 'applied' },
    intent: { health: null, kitchen: null, core: {
      targets: [{ entityType: 'app_state', entityId: 'app', action: 'update', expectedRevision: 1 }], sourceDrafts: [],
    } },
    coreReceipt: {
      operationId: coreId, profileId: coreProfileId, operationType: 'onboarding_step_save', schemaVersion: 1, domain: 'core',
      stagingHash: await sha256(canonicalJson(staging)), fencingToken: 1, appliedAt: coreAt,
      effects: [{ entityType: 'app_state', entityId: 'app', action: 'update', previousRevision: 1, resultingRevision: 2 }],
    },
  })
  return { operation, state: staging.payload[0].record }
}
