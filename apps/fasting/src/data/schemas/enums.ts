import { z } from 'zod'

export const sexForCalculationsSchema = z.enum(['male', 'female'])
export const activityLevelSchema = z.enum(['sedentary', 'light', 'moderate', 'high', 'very_high'])
export const routineTypeSchema = z.enum(['regular', 'variable', 'night', 'combined'])
export const fastingModeSchema = z.enum(['flexible', 'habitual', 'disabled'])
export const goalTypeSchema = z.enum([
  'reduce_fat', 'protect_muscle', 'habits', 'schedules',
  'night_hunger', 'digestive_wellbeing', 'maintain_weight', 'hydration',
])
export const goalStatusSchema = z.enum(['active', 'paused', 'completed'])
export const dietTypeSchema = z.enum(['omnivore', 'vegetarian', 'vegan', 'pescatarian', 'custom'])
export const carbohydratePreferenceSchema = z.enum(['no_preference', 'moderate', 'reduced'])
export const cookingPreferenceSchema = z.enum(['quick', 'simple', 'any'])
export const budgetPreferenceSchema = z.enum(['economical', 'moderate', 'flexible'])
export const hungerFrequencySchema = z.enum(['occasional', 'frequent', 'daily'])
export const hungerPeriodSchema = z.enum(['morning', 'afternoon', 'night', 'early_morning'])
export const themeSchema = z.enum(['auto', 'light', 'dark'])
export const accessibilityPreferenceSchema = z.enum(['auto', 'normal', 'reduced'])
export const onboardingStatusSchema = z.enum(['not_started', 'in_progress', 'completed'])
export const operationStatusSchema = z.enum(['pending', 'running', 'completed', 'failed', 'recovery_required'])
export const metricKeySchema = z.enum([
  'weight_measurements', 'calories', 'balance', 'protein_macros',
  'activity', 'hydration', 'sleep', 'streaks',
])
export const consentKeySchema = z.enum([
  'sync.health', 'sync.kitchen', 'backup.health', 'backup.kitchen', 'ai.culinary', 'ai.digestive',
  'photos.meals', 'photos.recipes', 'photos.receipts', 'photos.progress',
])

export type SexForCalculations = z.infer<typeof sexForCalculationsSchema>
export type ActivityLevel = z.infer<typeof activityLevelSchema>
export type RoutineType = z.infer<typeof routineTypeSchema>
export type FastingMode = z.infer<typeof fastingModeSchema>
export type GoalType = z.infer<typeof goalTypeSchema>
export type GoalStatus = z.infer<typeof goalStatusSchema>
export type DietType = z.infer<typeof dietTypeSchema>
export type CarbohydratePreference = z.infer<typeof carbohydratePreferenceSchema>
export type CookingPreference = z.infer<typeof cookingPreferenceSchema>
export type BudgetPreference = z.infer<typeof budgetPreferenceSchema>
export type HungerFrequency = z.infer<typeof hungerFrequencySchema>
export type HungerPeriod = z.infer<typeof hungerPeriodSchema>
export type Theme = z.infer<typeof themeSchema>
export type AccessibilityPreference = z.infer<typeof accessibilityPreferenceSchema>
export type OnboardingStatus = z.infer<typeof onboardingStatusSchema>
export type OperationStatus = z.infer<typeof operationStatusSchema>
export type MetricKey = z.infer<typeof metricKeySchema>
export type ConsentKey = z.infer<typeof consentKeySchema>
