import { z } from 'zod'
import { dietTypeSchema } from './enums'
import { mealTypes } from './journal'

// Contract between the app and the analysis server: only the kitchen, never health records.
const list = z.string().max(1000)

export const recipesRequestSchema = z.strictObject({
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
