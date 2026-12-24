import { z } from 'zod'
import { dietTypeSchema } from './enums'
import { mealTypes } from './journal'
import { recipeSchema } from './recipes'
import { civilDateSchema, editableMetadata, uuidSchema } from './primitives'

// Preview records of the kitchen: tastes, what is at home, what to buy and what is planned.
export const places = ['pantry', 'fridge', 'freezer'] as const
export const tastesId = '7c0e2a51-5d4b-4c58-9d55-2f6a1f0b9a01'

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
  // A suggested recipe the person chose to keep.
  z.strictObject({ ...common, kind: z.literal('recipe'), recipe: recipeSchema }),
  // A plan is not what was eaten: `eaten` only marks that the person recorded it as a meal.
  z.strictObject({
    ...common, kind: z.literal('plan'), date: civilDateSchema, meal: z.enum(mealTypes),
    description: z.string().trim().min(1).max(200), portion: z.string().max(120), eaten: z.boolean(),
  }),
])

export type KitchenRecord = z.infer<typeof kitchenRecordSchema>
export type KitchenKind = KitchenRecord['kind']
export type KitchenOf<K extends KitchenKind> = Extract<KitchenRecord, { kind: K }>
type Content<T> = T extends unknown ? Omit<T, 'id' | 'revision' | 'createdAt' | 'updatedAt'> : never
export type KitchenInput = Content<KitchenRecord>
