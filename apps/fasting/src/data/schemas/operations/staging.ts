import { z } from 'zod'
import { appStateSchema } from '../core'
import { consentStagingChangeSchema } from './consent-staging'
import { fastingPreferenceSchema } from '../fasting'
import { uuidSchema } from '../primitives'
import { goalSchema, healthProfileSchema, measurementSchema, profileSchema } from '../health'
import { dietaryPreferenceSchema, preferencesSchema } from '../preferences'
import {
  belongsToProfile, canonicalInstant, createPrecondition, updatePrecondition,
  operationEnvelope, operationInstantSchema, sourceDraftsSchema, uniqueRefs, type EntityId, type EntityType,
} from './common'

type Editable = { revision: number; createdAt: string; updatedAt: string }
type Identified = ({ id: string } | { profileId: string }) & { profileId?: string; activeProfileId?: string | null }

function change<K extends Exclude<EntityType, 'consent' | 'consent_event'>, T extends Editable & Identified>(
  entityType: K, definitive: z.ZodType<T>,
) {
  const fields = {
    entityType: z.literal(entityType), entityId: entityType === 'app_state' ? z.literal('app') : uuidSchema,
    record: definitive,
  }
  return z.discriminatedUnion('action', [
    z.strictObject({ ...fields, ...createPrecondition }),
    z.strictObject({ ...fields, ...updatePrecondition }),
  ]).refine(({ expectedRevision, entityId, record }) => (
    entityId === ('id' in record ? record.id : record.profileId)
    && record.revision === (expectedRevision ?? 0) + 1
  )).transform(change => {
    const { record } = change
    return {
      ...change,
      record: {
        ...record, createdAt: canonicalInstant(record.createdAt), updatedAt: canonicalInstant(record.updatedAt),
        ...('measuredAt' in record && typeof record.measuredAt === 'string'
          ? { measuredAt: canonicalInstant(record.measuredAt) } : {}),
      },
    }
  })
}

const healthChange = z.discriminatedUnion('entityType', [
  change('profile', profileSchema),
  change('goal', goalSchema),
  change('measurement', measurementSchema),
  change('fasting_preference', fastingPreferenceSchema),
  change('health_profile', healthProfileSchema),
])

const kitchenChange = change('dietary_preference', dietaryPreferenceSchema)

// Routine staging cannot carry metric visibility changes.
const existingCoreChanges = [
  change('routine_preference', preferencesSchema.omit({ metricsHidden: true })),
  change('app_state', appStateSchema),
] as const

function staging<const D extends 'health' | 'kitchen' | 'core', C extends {
  entityType: EntityType; entityId: EntityId
  record: Identified
}>(domain: D, changeSchema: z.ZodType<C>) {
  return z.strictObject({
    ...operationEnvelope, domain: z.literal(domain), payload: z.array(changeSchema).min(1),
    sourceDrafts: sourceDraftsSchema, createdAt: operationInstantSchema,
  }).refine(({ profileId, payload }) => uniqueRefs(payload) && payload.every(change => (
    belongsToProfile(change, profileId) && (
      change.record.profileId === undefined || change.record.profileId === profileId
    ) && (change.record.activeProfileId == null || change.record.activeProfileId === profileId)
  )))
}

export const healthStagingSchema = staging('health', healthChange)
export const kitchenStagingSchema = staging('kitchen', kitchenChange)
export const corePreparationStagingSchema = staging('core', z.discriminatedUnion('entityType', existingCoreChanges))
export const coreStagingSchema = staging('core', z.discriminatedUnion('entityType', [
  ...existingCoreChanges, consentStagingChangeSchema,
])).refine(({ payload }) => {
  const eventIds = payload.flatMap(change => change.entityType === 'consent' && change.eventId ? [change.eventId] : [])
  return new Set(eventIds).size === eventIds.length
})

export type HealthStaging = z.infer<typeof healthStagingSchema>
export type KitchenStaging = z.infer<typeof kitchenStagingSchema>
export type CoreStaging = z.infer<typeof coreStagingSchema>
