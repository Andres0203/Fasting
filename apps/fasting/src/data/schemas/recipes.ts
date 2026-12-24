import { z } from 'zod'
import { dietTypeSchema } from './enums'
import { mealTypes } from './journal'

// Contract between the app and the analysis server: only the kitchen, never health records.
const list = z.string().max(1000)

const names = (max: number, length = 80) => z.array(z.string().min(1).max(length)).max(max)

/** What was learned on the device, reduced to what a recipe needs. Omitted when there is nothing. */
export const recipeMemorySchema = z.strictObject({
  /** Tastes the person confirmed. */
  likes: names(10), dislikes: names(10),
  /** Seen often in their meals; not necessarily favourites. */
  frequent: names(12), usualDishes: names(5, 120),
  /** Recipes they cooked and rated well, with the changes they made. */
  liked: z.array(z.strictObject({ title: z.string().min(1).max(120), changes: z.string().max(160) })).max(8),
  /** Recipes they disliked or dismissed. */
  avoid: names(10, 120),
  minutes: z.int().min(1).max(600).nullable(),
})

export type RecipeMemory = z.infer<typeof recipeMemorySchema>

export const recipesRequestSchema = z.strictObject({
  memory: recipeMemorySchema.optional(),
  meal: z.enum(mealTypes),
  /** Whether ingredients that are not at home may be suggested. */
  extras: z.boolean(),
  pantry: z.array(z.string().min(1).max(80)).max(120),
  diet: dietTypeSchema.nullable(),
  likes: list, dislikes: list, allergies: list, excluded: list,
})

export type RecipesRequest = z.infer<typeof recipesRequestSchema>

const kcal = z.int().min(0).max(10000)

export const recipeSchema = z.strictObject({
  title: z.string().min(1).max(120),
  servings: z.int().min(1).max(20),
  minutes: z.int().min(1).max(600),
  ingredients: z.array(z.strictObject({
    name: z.string().min(1).max(80), quantity: z.string().max(60), atHome: z.boolean(),
  })).min(1).max(30),
  steps: z.array(z.string().min(1).max(400)).min(1).max(15),
  /** Per serving. */
  kcalMin: kcal,
  kcalMax: kcal,
}).refine(recipe => recipe.kcalMin <= recipe.kcalMax)

export type Recipe = z.infer<typeof recipeSchema>

export const recipesSchema = z.strictObject({ recipes: z.array(recipeSchema).max(3), note: z.string().max(400) })

export type Recipes = z.infer<typeof recipesSchema>
