import { z } from 'zod'
import {
  accessibilityPreferenceSchema, budgetPreferenceSchema, carbohydratePreferenceSchema,
  cookingPreferenceSchema, dietTypeSchema, metricKeySchema, routineTypeSchema, themeSchema,
} from './enums'
import { declaredListSchema, editableMetadata, localTimeSchema, nonnegativeIntegerSchema, uuidSchema } from './primitives'

export const preferencesSchema = z.strictObject({
  profileId: uuidSchema,
  routineType: routineTypeSchema.nullable(),
  usualSleepTime: localTimeSchema.nullable(),
  usualWakeTime: localTimeSchema.nullable(),
  usualMealCount: nonnegativeIntegerSchema.nullable(),
  metricsHidden: z.boolean(),
  ...editableMetadata,
})

export const dietaryPreferenceSchema = z.strictObject({
  profileId: uuidSchema,
  dietType: dietTypeSchema.nullable(),
  customDietDescription: z.string().nullable(),
  preferredFoods: declaredListSchema,
  dislikedFoods: declaredListSchema,
  excludedFoods: declaredListSchema,
  allergies: declaredListSchema,
  intolerances: declaredListSchema,
  carbohydratePreference: carbohydratePreferenceSchema.nullable(),
  cookingPreference: cookingPreferenceSchema.nullable(),
  budgetPreference: budgetPreferenceSchema.nullable(),
  maxPreparationMinutes: nonnegativeIntegerSchema.nullable(),
  ...editableMetadata,
})

export const appearancePreferenceSchema = z.strictObject({
  profileId: uuidSchema,
  theme: themeSchema,
  transparency: accessibilityPreferenceSchema,
  motion: accessibilityPreferenceSchema,
  ...editableMetadata,
})

export const metricVisibilitySchema = z.strictObject({
  profileId: uuidSchema,
  metricKey: metricKeySchema,
  visible: z.boolean(),
  ...editableMetadata,
})

// Explicit initialization values. Decoding an existing record never fills missing fields.
export const initialAppearance = {
  theme: 'auto', transparency: 'auto', motion: 'auto',
} as const satisfies Pick<AppearancePreference, 'theme' | 'transparency' | 'motion'>
export const initialStreakVisibility = {
  metricKey: 'streaks', visible: false,
} as const satisfies Pick<MetricVisibility, 'metricKey' | 'visible'>

export type Preferences = z.infer<typeof preferencesSchema>
export type DietaryPreference = z.infer<typeof dietaryPreferenceSchema>
export type AppearancePreference = z.infer<typeof appearancePreferenceSchema>
export type MetricVisibility = z.infer<typeof metricVisibilitySchema>
