import { z } from 'zod'
import { mealItemSchema } from './meal-analysis'
import { editableMetadata, positiveNumberSchema, utcInstantSchema, uuidSchema } from './primitives'

// Synthetic preview records for meals, hydration, progress and wellbeing. Not an approved production
// contract: only weight follows the fields of the approved Measurement (value, kg, instant).
export const beverageTypes = ['water', 'sparkling', 'soda_sugar', 'soda_zero', 'juice', 'coffee', 'tea', 'milk', 'sports', 'other'] as const
export const mealTypes = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export const measureTypes = ['waist', 'hip', 'chest', 'arm', 'thigh'] as const
export const activityTypes = ['walk', 'run', 'bike', 'strength', 'sport', 'dance', 'chores', 'other'] as const
export const efforts = ['light', 'moderate', 'vigorous'] as const
export const triggerTypes = ['stress', 'fatigue', 'boredom', 'restriction', 'coffee', 'alcohol', 'other'] as const
export const triggerLabels: Record<typeof triggerTypes[number], string> = {
  stress: 'Estrés', fatigue: 'Fatiga', boredom: 'Aburrimiento', restriction: 'Restricción',
  coffee: 'Café', alcohol: 'Alcohol', other: 'Otro',
}
export const symptomLabels: Record<typeof symptomTypes[number], string> = {
  none: 'Sin molestias', bloating: 'Inflamación o distensión', gas: 'Gases', pain: 'Dolor abdominal', diarrhea: 'Diarrea', constipation: 'Estreñimiento',
  urgency: 'Urgencia intestinal', nausea: 'Náuseas', reflux: 'Reflujo',
}

// 'none' records that a meal sat well, so days without trouble are not confused with missing data.
export const symptomTypes = ['none', 'bloating', 'gas', 'pain', 'diarrhea', 'constipation', 'urgency', 'nausea', 'reflux'] as const

const shortText = z.string().max(120).nullable()
const energy = z.int().min(0).max(20000).nullable().default(null)
const level = z.int().min(1).max(5).nullable()
const common = { id: uuidSchema, at: utcInstantSchema, notes: z.string().max(4000).nullable(), ...editableMetadata }

export const journalEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...common, kind: z.literal('beverage'), type: z.enum(beverageTypes), volumeMl: z.int().min(1).max(5000) }),
  // What was actually eaten; planned meals are not part of this record. The energy range is an
  // estimate the person confirmed. Defaults read the meals saved before it existed.
  z.strictObject({
    ...common, kind: z.literal('meal'), type: z.enum(mealTypes).nullable(),
    description: z.string().min(1).max(4000), portion: shortText,
    kcalMin: energy, kcalMax: energy,
    // Breakdown of the estimate, kept so a repeated meal needs no new analysis.
    items: z.array(mealItemSchema).max(20).default([]),
  }).refine(row => row.kcalMin === null || row.kcalMax === null || row.kcalMin <= row.kcalMax, { path: ['kcalMax'] }),
  z.strictObject({ ...common, kind: z.literal('weight'), value: positiveNumberSchema }),
  z.strictObject({
    ...common, kind: z.literal('activity'), type: z.enum(activityTypes), minutes: z.int().min(1).max(1440), effort: z.enum(efforts),
  }),
  // The person says every meal of the day of `at` is recorded. Without it no balance is worked out.
  z.strictObject({ ...common, kind: z.literal('day') }),
  // `at` is when the person woke up.
  z.strictObject({ ...common, kind: z.literal('sleep'), bedAt: utcInstantSchema, quality: level })
    .refine(row => {
      const slept = Date.parse(row.at) - Date.parse(row.bedAt)
      return slept > 0 && slept <= 86_400_000
    }, { path: ['bedAt'] }),
  z.strictObject({ ...common, kind: z.literal('measure'), type: z.enum(measureTypes), value: positiveNumberSchema }),
  z.strictObject({
    ...common, kind: z.literal('mood'), hunger: level, anxiety: level, emotion: shortText, context: shortText,
    foods: shortText, triggers: z.array(z.enum(triggerTypes)), strategy: shortText, outcome: shortText,
  }).refine(row => row.hunger !== null || row.anxiety !== null, { path: ['hunger'] }),
  z.strictObject({
    ...common, kind: z.literal('digestion'), symptoms: z.array(z.enum(symptomTypes)),
    intensity: z.int().min(0).max(10).nullable(), durationMinutes: z.int().nonnegative().nullable(),
    bristol: z.int().min(1).max(7).nullable(),
    // Meal the observation was noted after. It does not claim that the meal caused it.
    // The default reads the records saved before this field existed.
    mealId: uuidSchema.nullable().default(null),
  }).refine(row => row.symptoms.length > 0 || row.bristol !== null, { path: ['symptoms'] })
    .refine(row => !row.symptoms.includes('none') || row.symptoms.length === 1, { path: ['symptoms'] }),
])

export type JournalEntry = z.infer<typeof journalEntrySchema>
export type JournalKind = JournalEntry['kind']
export type EntryOf<K extends JournalKind> = Extract<JournalEntry, { kind: K }>
type Stored<T> = Omit<T, 'id' | 'revision' | 'createdAt' | 'updatedAt'>
// A meal without a breakdown may omit it; saving fills the empty list.
type Content<T> = T extends { items: unknown } ? Omit<Stored<T>, 'items'> & Partial<Pick<T, 'items'>>
  : T extends unknown ? Stored<T> : never
export type JournalInput = Content<JournalEntry>

// At most one unsaved form per kind. Values are the raw control strings.
export const journalDraftSchema = z.strictObject({
  kind: z.enum(['beverage', 'meal', 'weight', 'measure', 'mood', 'digestion', 'sleep', 'activity']),
  entryId: uuidSchema.nullable(),
  revision: z.int().positive().nullable(),
  values: z.record(z.string(), z.string()),
})

export type JournalDraft = z.infer<typeof journalDraftSchema>

export const journalSettingsSchema = z.strictObject({
  id: z.literal('settings'),
  hydrationGoalMl: z.int().min(1).max(10000).nullable(),
})
