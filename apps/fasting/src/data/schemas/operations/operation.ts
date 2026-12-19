import { z } from 'zod'
import { errorCodes } from '../../errors/domain-error'
import { operationStatusSchema } from '../enums'
import { nonnegativeIntegerSchema, revisionSchema, uuidSchema } from '../primitives'
import {
  belongsToProfile, createPrecondition, entityRef, updatePrecondition, operationInstantSchema,
  operationSchemaVersion, operationTypeSchema, refKey, sourceDraftsSchema, uniqueRefs, type EntityId, type EntityType,
} from './common'
import { matchesEffects } from './effects'
import { coreReceiptSchema } from './receipts'
import { coreStagingSchema } from './staging'

const stepSchema = z.enum(['not_required', 'pending', 'prepared', 'applied', 'verified'])

function target<K extends EntityType>(entityType: K) {
  const fields = entityRef(entityType)
  return z.discriminatedUnion('action', [
    z.strictObject({ ...fields, ...createPrecondition }),
    z.strictObject({ ...fields, ...updatePrecondition }),
  ])
}

function intent<T extends { entityType: EntityType; entityId: EntityId }>(targetSchema: z.ZodType<T>) {
  return z.strictObject({
    targets: z.array(targetSchema).min(1).refine(uniqueRefs), sourceDrafts: sourceDraftsSchema,
  }).nullable()
}

const healthTarget = z.discriminatedUnion('entityType', [
  target('profile'), target('goal'), target('measurement'), target('fasting_preference'), target('health_profile'),
])
const coreTarget = z.discriminatedUnion('entityType', [
  target('routine_preference'), target('app_state'), target('consent'),
])

const operationFields = z.strictObject({
  id: uuidSchema, profileId: uuidSchema, type: operationTypeSchema, schemaVersion: operationSchemaVersion,
  revision: revisionSchema, status: operationStatusSchema,
  steps: z.strictObject({ health: stepSchema, kitchen: stepSchema, core: stepSchema }),
  intent: z.strictObject({
    health: intent(healthTarget), kitchen: intent(target('dietary_preference')), core: intent(coreTarget),
  }),
  attemptCount: nonnegativeIntegerSchema, lastErrorCode: z.enum(errorCodes).nullable(),
  ownerId: uuidSchema.nullable(), leaseExpiresAt: operationInstantSchema.nullable(),
  fencingToken: nonnegativeIntegerSchema,
  terminationReason: z.enum(['error', 'cancelled']).nullable(),
  createdAt: operationInstantSchema, updatedAt: operationInstantSchema, completedAt: operationInstantSchema.nullable(),
  coreStaging: coreStagingSchema.nullable(), coreReceipt: coreReceiptSchema.nullable(),
})

const domains = ['health', 'kitchen', 'core'] as const
type OperationFields = z.infer<typeof operationFields>

function matchesCoreStaging(row: OperationFields) {
  const { coreStaging, intent } = row
  if (!coreStaging) return true
  if (!intent.core || intent.core.sourceDrafts.length !== coreStaging.sourceDrafts.length
    || intent.core.targets.length !== coreStaging.payload.length) return false

  const sources = new Map(intent.core.sourceDrafts.map(source => [source.id, source.revision]))
  const targets = new Map(intent.core.targets.map(target => [refKey(target), target]))
  return coreStaging.sourceDrafts.every(source => sources.get(source.id) === source.revision)
    && coreStaging.payload.every(change => {
      const target = targets.get(refKey(change))
      return target?.action === change.action && target.expectedRevision === change.expectedRevision
    })
}

function matchesCoreReceipt(row: OperationFields) {
  if (!row.coreReceipt) return true
  if (!row.intent.core || row.coreReceipt.fencingToken > row.fencingToken) return false
  if (row.coreStaging?.payload.some(change => change.entityType === 'consent')
    && !matchesEffects(row.coreStaging, row.coreReceipt.effects)) return false
  // Keep parsing previously stored receipt shapes. V2 requires actual staging
  // and the exact derived effect set before it recognizes any evidence.
  const effects = row.coreReceipt.effects.filter(effect => effect.entityType !== 'consent_event')
  if (effects.length !== row.intent.core.targets.length) return false
  const targets = new Map(row.intent.core.targets.map(target => [refKey(target), target]))
  return effects.every(effect => {
    const target = targets.get(refKey(effect))
    return target?.action === effect.action && target.expectedRevision === effect.previousRevision
  })
}

export const operationSchema = operationFields.superRefine((row, ctx) => {
  const { status, steps, intent, coreStaging, coreReceipt } = row
  function invalid(field: keyof OperationFields) {
    ctx.addIssue({ code: 'custom', path: [field] })
  }
  if (domains.every(domain => intent[domain] === null)) invalid('intent')
  for (const domain of domains) {
    const planned = intent[domain]
    if ((steps[domain] === 'not_required') !== (planned === null)) invalid('steps')
    if (planned?.targets.some(ref => !belongsToProfile(ref, row.profileId))) invalid('intent')
  }
  if ((row.ownerId === null) !== (row.leaseExpiresAt === null) || (row.ownerId && row.fencingToken === 0)) {
    invalid('ownerId')
  }
  if ((status === 'completed') !== (row.completedAt !== null)) invalid('completedAt')
  if (status === 'completed' && domains.some(domain => steps[domain] !== 'not_required' && steps[domain] !== 'verified')) {
    invalid('steps')
  }
  if ((status === 'failed') !== (row.terminationReason !== null)
    || (row.terminationReason === 'error' && !row.lastErrorCode)) invalid('terminationReason')
  if (status === 'failed' && domains.some(domain => steps[domain] === 'applied')) invalid('steps')
  if (row.terminationReason === 'cancelled'
    && (row.ownerId !== null || coreReceipt || domains.some(domain => ['applied', 'verified'].includes(steps[domain])))) {
    invalid('terminationReason')
  }
  for (const field of ['coreStaging', 'coreReceipt'] as const) {
    const embedded = row[field]
    if (embedded && (embedded.operationId !== row.id || embedded.profileId !== row.profileId
      || embedded.operationType !== row.type)) invalid(field)
  }
  if (!matchesCoreStaging(row)) invalid('coreStaging')
  if (!matchesCoreReceipt(row)) invalid('coreReceipt')
})

export type Operation = z.infer<typeof operationSchema>
