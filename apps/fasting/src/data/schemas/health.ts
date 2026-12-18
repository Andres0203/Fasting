import { z } from 'zod'
import { civilDateInTimezone, completedCivilYears } from '../../domain/profile/civil-age'
import { activityLevelSchema, goalStatusSchema, goalTypeSchema, hungerFrequencySchema, hungerPeriodSchema, sexForCalculationsSchema } from './enums'
import {
  civilDateSchema, declaredListSchema, editableMetadata, nonnegativeIntegerSchema,
  positiveNumberSchema, timezoneSchema, utcInstantSchema, uuidSchema,
} from './primitives'

export function createProfileSchema(now: () => Date = () => new Date()) {
  return z.strictObject({
    id: uuidSchema,
    displayName: z.string().max(80).nullable(),
    birthDate: civilDateSchema.nullable(),
    ageYears: nonnegativeIntegerSchema.nullable(),
    ageRecordedAt: civilDateSchema.nullable(),
    sexForCalculations: sexForCalculationsSchema.nullable(),
    heightCm: positiveNumberSchema.nullable(),
    activityLevel: activityLevelSchema.nullable(),
    timezone: timezoneSchema,
    ...editableMetadata,
  }).superRefine((profile, context) => {
    const { birthDate, ageYears, ageRecordedAt, timezone } = profile
    // Refinements can still run after a field-level constraint fails.
    if (!timezoneSchema.safeParse(timezone).success) return
    const today = civilDateInTimezone(now(), timezone)
    if (birthDate !== null && birthDate > today) {
      context.addIssue({ code: 'custom', path: ['birthDate'] })
    }

    if ((ageYears === null) !== (ageRecordedAt === null)
      || (ageRecordedAt !== null && ageRecordedAt > today)) {
      context.addIssue({ code: 'custom', path: ['ageRecordedAt'] })
    }
    if (birthDate !== null && ageRecordedAt !== null && ageYears !== null
      && (ageRecordedAt < birthDate || completedCivilYears(birthDate, ageRecordedAt) !== ageYears)) {
      context.addIssue({ code: 'custom', path: ['ageYears'] })
    }
  })
}

export const profileSchema = createProfileSchema()

const goalFields = {
  id: uuidSchema,
  profileId: uuidSchema,
  priority: z.int(),
  status: goalStatusSchema,
  targetDate: civilDateSchema.nullable(),
  ...editableMetadata,
}

export const goalSchema = z.union([
  z.strictObject({
    ...goalFields,
    type: goalTypeSchema,
    targetValue: z.null(),
    targetUnit: z.null(),
  }),
  z.strictObject({
    ...goalFields,
    type: goalTypeSchema.extract(['reduce_fat']),
    targetValue: positiveNumberSchema,
    targetUnit: z.literal('kg'),
  }),
])

export const measurementSchema = z.strictObject({
  id: uuidSchema,
  profileId: uuidSchema,
  type: z.literal('weight'),
  value: positiveNumberSchema,
  unit: z.literal('kg'),
  measuredAt: utcInstantSchema,
  source: z.literal('manual'),
  ...editableMetadata,
})

export const healthProfileSchema = z.strictObject({
  profileId: uuidSchema,
  reportedConditions: declaredListSchema,
  reportedMedications: declaredListSchema,
  digestiveTriggers: declaredListSchema,
  digestiveSymptoms: declaredListSchema,
  eatingDifficulties: declaredListSchema,
  physicalLimitations: declaredListSchema,
  usualHungerPeriods: z.array(hungerPeriodSchema).nullable(),
  hungerFrequency: hungerFrequencySchema.nullable(),
  sleepQuality: z.int().min(1).max(5).nullable(),
  notes: z.string().max(4000).nullable(),
  ...editableMetadata,
})

export type Profile = z.infer<typeof profileSchema>
export type Goal = z.infer<typeof goalSchema>
export type Measurement = z.infer<typeof measurementSchema>
export type HealthProfile = z.infer<typeof healthProfileSchema>
