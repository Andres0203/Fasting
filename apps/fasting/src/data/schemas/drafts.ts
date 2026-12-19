import { z } from 'zod'
import { civilDateInTimezone, completedCivilYears } from '../../domain/profile/civil-age'
import { DomainError } from '../errors/domain-error'
import { fastingModeSchema, goalTypeSchema } from './enums'
import { fastingMinutesSchema } from './fasting'
import { goalSchema, healthProfileSchema, measurementSchema, profileSchema } from './health'
import { dietaryPreferenceSchema, preferencesSchema } from './preferences'
import { editableMetadata, localTimeSchema, positiveNumberSchema, revisionSchema, timezoneSchema, uuidSchema, validate } from './primitives'

export const healthFormKeys = z.enum([
  'personal_profile', 'goals', 'fasting_preferences', 'health_profile', 'routine_preferences',
])
export const kitchenFormKeys = z.enum(['dietary_preferences'])

const profileFields = z.strictObject(profileSchema.shape).omit({
  id: true, createdAt: true, updatedAt: true, revision: true,
}).partial()

const initialMeasurement = measurementSchema.omit({
  profileId: true, createdAt: true, updatedAt: true, revision: true,
}).partial().required({ id: true })

const profilePayload = profileFields.extend({ initialMeasurement: initialMeasurement.optional() }).superRefine((row, ctx) => {
  const { birthDate, ageYears, ageRecordedAt, timezone } = row
  const today = timezoneSchema.safeParse(timezone).success && timezone
    ? civilDateInTimezone(new Date(), timezone) : undefined
  if (today && ((birthDate && birthDate > today) || (ageRecordedAt && ageRecordedAt > today))) {
    ctx.addIssue({ code: 'custom' })
  }
  if (ageYears !== undefined && ageRecordedAt !== undefined && ((ageYears === null) !== (ageRecordedAt === null))) {
    ctx.addIssue({ code: 'custom' })
  }
  if (birthDate && ageRecordedAt && typeof ageYears === 'number'
    && (birthDate > ageRecordedAt || completedCivilYears(birthDate, ageRecordedAt) !== ageYears)) {
    ctx.addIssue({ code: 'custom' })
  }
})

const goalEntry = goalSchema.options[0].omit({
  profileId: true, revision: true, createdAt: true, updatedAt: true, type: true, targetValue: true, targetUnit: true,
}).partial().required({ id: true }).extend({
  type: goalTypeSchema.optional(),
  targetValue: positiveNumberSchema.nullable().optional(),
  targetUnit: z.literal('kg').nullable().optional(),
}).refine(row => {
  const { type, targetValue, targetUnit } = row
  if (type !== undefined && type !== 'reduce_fat' && (typeof targetValue === 'number' || targetUnit === 'kg')) return false
  return targetValue === undefined || targetUnit === undefined || (targetValue === null) === (targetUnit === null)
})

const fastingPayload = z.strictObject({
  mode: fastingModeSchema,
  timezone: timezoneSchema,
  fastingMinutes: fastingMinutesSchema.nullable(),
  usualStartTime: localTimeSchema.nullable(),
}).partial().refine(row => {
  const { mode, fastingMinutes, usualStartTime } = row
  if (mode === undefined) return true
  if (mode !== 'habitual' && typeof usualStartTime === 'string') return false
  if (mode === 'habitual' && usualStartTime === null) return false
  return fastingMinutes === undefined || (mode === 'disabled') === (fastingMinutes === null)
})

const noMetadata = { profileId: true, createdAt: true, updatedAt: true, revision: true } as const
const baseRevision = revisionSchema.nullable()
const profileBase = z.strictObject({ profile: baseRevision })
const singleBase = profileBase.extend({ record: baseRevision })

function form<const K extends string, P extends z.ZodType, B extends z.ZodType>(
  formKey: K, payload: P, baseRevisions: B,
) {
  return z.strictObject({
    id: uuidSchema, profileId: uuidSchema, schemaVersion: z.literal(1),
    formKey: z.literal(formKey), payload, baseRevisions,
    ...editableMetadata,
  })
}

const personalProfile = form('personal_profile', profilePayload, profileBase.extend({
  measurement: z.strictObject({ id: uuidSchema, revision: baseRevision }).optional(),
})).refine(({ payload, baseRevisions }) => payload.initialMeasurement?.id === baseRevisions.measurement?.id)

const goals = form('goals', z.strictObject({ goals: z.array(goalEntry).optional() }), profileBase.extend({
  goals: z.record(uuidSchema, baseRevision),
})).refine(({ payload, baseRevisions }) => {
  const ids = (payload.goals ?? []).map(goal => goal.id)
  return new Set(ids).size === ids.length && Object.keys(baseRevisions.goals).length === ids.length
    && ids.every(id => Object.hasOwn(baseRevisions.goals, id))
})

export const healthDraftSchema = z.discriminatedUnion('formKey', [
  personalProfile,
  goals,
  form('fasting_preferences', fastingPayload, singleBase),
  form('health_profile', healthProfileSchema.omit(noMetadata).partial(), singleBase),
  form('routine_preferences', preferencesSchema.omit({ ...noMetadata, metricsHidden: true }).partial(), singleBase),
])

export const kitchenDraftSchema = form(
  'dietary_preferences', dietaryPreferenceSchema.omit(noMetadata).partial(), singleBase,
)

export type HealthDraft = z.infer<typeof healthDraftSchema>
export type KitchenDraft = z.infer<typeof kitchenDraftSchema>
export type Draft = HealthDraft | KitchenDraft
export type DraftFormKey = Draft['formKey']
export type DraftFor<K extends DraftFormKey> = Extract<Draft, { formKey: K }>
type WithoutMetadata<D extends Draft> = D extends Draft ? Omit<D, keyof typeof editableMetadata | 'schemaVersion'> : never
export type DraftInput<K extends DraftFormKey = DraftFormKey> = WithoutMetadata<DraftFor<K>>

const storedVersion = z.object({ schemaVersion: revisionSchema })

export function decodeDraft<D extends Draft>(schema: z.ZodType<D>, raw: unknown): D {
  const { schemaVersion } = validate(storedVersion, raw)
  if (schemaVersion !== 1) throw new DomainError('SCHEMA_INCOMPATIBLE')
  return validate(schema, raw)
}
