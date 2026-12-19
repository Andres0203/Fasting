import { z } from 'zod'
import { consentKeySchema } from '../enums'
import { revisionSchema, utcInstantSchema, uuidSchema } from '../primitives'

export const operationTypeSchema = z.enum(['onboarding_step_save', 'onboarding_complete', 'profile_update'])
export const operationSchemaVersion = z.literal(1)

export function canonicalInstant(value: string) {
  // Normalize UTC fractions without throwing away digits beyond milliseconds.
  return value.replace(/(\.\d*?[1-9])0+Z$/, '$1Z').replace(/\.0+Z$/, 'Z')
}

export const operationInstantSchema = utcInstantSchema.transform(canonicalInstant)
export const operationEnvelope = {
  operationId: uuidSchema, profileId: uuidSchema, operationType: operationTypeSchema,
  schemaVersion: operationSchemaVersion,
}

export const consentIdSchema = z.strictObject({ profileId: uuidSchema, consentKey: consentKeySchema })

export const entityKeys = {
  profile: uuidSchema, goal: uuidSchema, measurement: uuidSchema,
  fasting_preference: uuidSchema, health_profile: uuidSchema, dietary_preference: uuidSchema,
  routine_preference: uuidSchema, app_state: z.literal('app'), consent: consentIdSchema, consent_event: uuidSchema,
} as const

export type EntityType = keyof typeof entityKeys
export type EntityId = z.infer<(typeof entityKeys)[EntityType]>
export function entityRef<K extends EntityType>(entityType: K) {
  return { entityType: z.literal(entityType), entityId: entityKeys[entityType] }
}

export function refKey({ entityType, entityId }: { entityType: EntityType; entityId: EntityId }) {
  return entityType + '/' + JSON.stringify(entityId)
}

export function uniqueRefs(refs: readonly { entityType: EntityType; entityId: EntityId }[]) {
  return new Set(refs.map(refKey)).size === refs.length
}

export function belongsToProfile(ref: { entityType: EntityType; entityId: EntityId }, profileId: string) {
  switch (ref.entityType) {
    case 'profile':
    case 'fasting_preference':
    case 'health_profile':
    case 'dietary_preference':
    case 'routine_preference':
      return ref.entityId === profileId
    case 'consent':
      return typeof ref.entityId === 'object' && ref.entityId.profileId === profileId
    default:
      return true
  }
}

export const sourceDraftsSchema = z.array(z.strictObject({ id: uuidSchema, revision: revisionSchema }))
  .refine(sources => new Set(sources.map(source => source.id)).size === sources.length)

export const createPrecondition = { action: z.literal('create'), expectedRevision: z.null() }
export const updatePrecondition = { action: z.literal('update'), expectedRevision: revisionSchema }
