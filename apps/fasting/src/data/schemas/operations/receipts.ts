import { z } from 'zod'
import { revisionSchema } from '../primitives'
import {
  belongsToProfile, entityRef, operationEnvelope,
  operationInstantSchema, uniqueRefs, type EntityId, type EntityType,
} from './common'

function effect<K extends EntityType>(entityType: K) {
  const fields = entityRef(entityType)
  return z.discriminatedUnion('action', [
    z.strictObject({
      ...fields, action: z.literal('create'), previousRevision: z.null(), resultingRevision: z.literal(1),
    }),
    z.strictObject({
      ...fields, action: z.literal('update'), previousRevision: revisionSchema, resultingRevision: revisionSchema,
    }).refine(effect => effect.resultingRevision === effect.previousRevision + 1),
  ])
}

const healthEffect = z.discriminatedUnion('entityType', [
  effect('profile'), effect('goal'), effect('measurement'), effect('fasting_preference'), effect('health_profile'),
])
const kitchenEffect = effect('dietary_preference')

// Events are append-only and the definitive event schema has no editable revision.
const consentEventEffect = z.strictObject({
  ...entityRef('consent_event'), action: z.literal('create'),
  previousRevision: z.null(), resultingRevision: z.literal(1),
})
const coreEffect = z.discriminatedUnion('entityType', [
  effect('routine_preference'), effect('app_state'), effect('consent'), consentEventEffect,
])

function receipt<const D extends 'health' | 'kitchen' | 'core', E extends { entityType: EntityType; entityId: EntityId }>(
  domain: D, effectSchema: z.ZodType<E>,
) {
  return z.strictObject({
    ...operationEnvelope, domain: z.literal(domain), stagingHash: z.string().regex(/^[a-f0-9]{64}$/),
    fencingToken: revisionSchema, effects: z.array(effectSchema).min(1), appliedAt: operationInstantSchema,
  }).refine(receipt => uniqueRefs(receipt.effects) && receipt.effects.every(ref => belongsToProfile(ref, receipt.profileId)))
}

export const healthReceiptSchema = receipt('health', healthEffect)
export const kitchenReceiptSchema = receipt('kitchen', kitchenEffect)
export const coreReceiptSchema = receipt('core', coreEffect)

export type HealthReceipt = z.infer<typeof healthReceiptSchema>
export type KitchenReceipt = z.infer<typeof kitchenReceiptSchema>
export type CoreReceipt = z.infer<typeof coreReceiptSchema>
