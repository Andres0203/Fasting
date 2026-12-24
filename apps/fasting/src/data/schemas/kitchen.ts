import { z } from 'zod'
import { dietTypeSchema } from './enums'
import { mealTypes } from './journal'
import { recipeSchema } from './recipes'
import { civilDateSchema, editableMetadata, uuidSchema } from './primitives'

// Preview records of the kitchen: tastes, what is at home, what to buy and what is planned.
export const places = ['pantry', 'fridge', 'freezer'] as const
export const tastesId = '7c0e2a51-5d4b-4c58-9d55-2f6a1f0b9a01'
export const learningId = '7c0e2a51-5d4b-4c58-9d55-2f6a1f0b9a02'
export const ratings = ['liked', 'changes', 'disliked'] as const
export const satieties = ['hungry', 'right', 'full'] as const
/** What a verdict is about: an inferred taste, an observed habit or a proposed recipe. */
export const subjects = ['like', 'dislike', 'frequent', 'dish', 'recipe', 'avoid'] as const

export const learningAreas = ['cooking', 'routines', 'digestion', 'appetite'] as const
export type LearningArea = typeof learningAreas[number]

const name = z.string().trim().min(1).max(80)
const quantity = z.string().max(40)
const list = z.string().max(1000)
const common = { id: uuidSchema, ...editableMetadata }

export const kitchenRecordSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common, kind: z.literal('tastes'), diet: dietTypeSchema.nullable(),
    likes: list, dislikes: list, allergies: list, excluded: list,
  }),
  z.strictObject({ ...common, kind: z.literal('pantry'), name, quantity, place: z.enum(places) }),
  z.strictObject({ ...common, kind: z.literal('shopping'), name, quantity, done: z.boolean() }),
  // A recipe the person says they cooked, with what they thought of it. Only these teach tastes.
  z.strictObject({
    ...common, kind: z.literal('cooked'), title: z.string().min(1).max(120), date: civilDateSchema,
    ingredients: z.array(name).max(30), rating: z.enum(ratings).nullable(), satiety: z.enum(satieties).nullable(),
    minutes: z.int().min(1).max(600).nullable(), changes: z.string().max(300),
  }),
  // The person's answer to something observed or proposed. Observations themselves are never stored.
  z.strictObject({
    ...common, kind: z.literal('verdict'), subject: z.enum(subjects), name: z.string().min(1).max(120),
    answer: z.enum(['confirmed', 'rejected']),
  }),
  // `off` lists the areas switched off on their own; records written before it have none.
  z.strictObject({ ...common, kind: z.literal('learning'), enabled: z.boolean(), off: z.array(z.enum(learningAreas)).max(4).optional() }),
  // A suggested recipe the person chose to keep.
  z.strictObject({ ...common, kind: z.literal('recipe'), recipe: recipeSchema }),
  // A plan is not what was eaten: `eaten` only marks that the person recorded it as a meal.
  z.strictObject({
    ...common, kind: z.literal('plan'), date: civilDateSchema, meal: z.enum(mealTypes),
    description: z.string().trim().min(1).max(200), portion: z.string().max(120), eaten: z.boolean(),
  }),
])

export type KitchenRecord = z.infer<typeof kitchenRecordSchema>
export type Subject = typeof subjects[number]
export type KitchenKind = KitchenRecord['kind']
export type KitchenOf<K extends KitchenKind> = Extract<KitchenRecord, { kind: K }>
type Content<T> = T extends unknown ? Omit<T, 'id' | 'revision' | 'createdAt' | 'updatedAt'> : never
export type KitchenInput = Content<KitchenRecord>
