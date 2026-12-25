import type { FastSession } from '../../data/schemas/fast-session'
import type { JournalEntry, mealTypes } from '../../data/schemas/journal'
import type { KitchenRecord } from '../../data/schemas/kitchen'
import type { AnalysisRequest, EstimateRequest } from '../../data/schemas/meal-analysis'
import type { MenuRequest } from '../../data/schemas/menu'
import type { PatternsRequest } from '../../data/schemas/patterns'
import type { RecipeMemory, RecipesRequest } from '../../data/schemas/recipes'
import { plain } from '../journal/known-meals'
import { patternDays } from '../journal/patterns'
import { culinaryMemory, type CulinaryMemory } from '../learning/culinary'
import { effectiveTastes } from '../learning/restrictions'

/**
 * Everything that leaves the device for the AI is built here, from this installation's records only.
 * Each request carries what that task needs and nothing more.
 */
type Meal = typeof mealTypes[number]

export const photoContext = (image: string, detail: string): AnalysisRequest => ({ image, detail: detail.trim() })

export const estimateContext = (description: string, portion: string): EstimateRequest =>
  ({ description: description.slice(0, 500), portion })

export const patternsContext = (entries: readonly JournalEntry[], fasts: readonly FastSession[], today: string): PatternsRequest =>
  ({ days: patternDays(entries, fasts, today) })

/** The part of the culinary memory that helps with this recipe. Undefined when there is nothing. */
export function recipeMemory(memory: CulinaryMemory, meal: Meal): RecipeMemory | undefined {
  if (!memory.enabled) return undefined
  const likes = memory.likes.slice(0, 10).map(name => name.slice(0, 80))
  const said = new Set([...likes, ...memory.dislikes].map(plain))
  const result: RecipeMemory = {
    likes,
    dislikes: memory.dislikes.slice(0, 10).map(name => name.slice(0, 80)),
    frequent: memory.ingredients.map(row => row.name).filter(name => !said.has(plain(name))).slice(0, 12),
    usualDishes: memory.dishes.filter(row => row.meal === meal).slice(0, 5).map(row => row.name),
    liked: memory.cooked.filter(dish => dish.rating !== 'disliked').slice(0, 8)
      // Said by the person when rating it; it travels with the changes, so the server needs nothing new.
      .map(dish => ({ title: dish.title, changes: [dish.hungry && 'Me dejó con hambre.', dish.changes].filter(Boolean).join(' ').slice(0, 160) })),
    avoid: memory.avoid.slice(0, 10),
    minutes: memory.cookingMinutes,
  }
  return Object.values(result).some(value => Array.isArray(value) ? value.length : value !== null) ? result : undefined
}

export function recipesContext(records: readonly KitchenRecord[], entries: readonly JournalEntry[], meal: Meal,
  extras: boolean, today: string): RecipesRequest {
  const tastes = effectiveTastes(records)
  const memory = recipeMemory(culinaryMemory(entries, records, today), meal)
  return {
    meal, extras,
    pantry: records.flatMap(row => row.kind === 'pantry' ? [row.name] : []).slice(0, 120),
    diet: tastes?.diet ?? null, likes: tastes?.likes ?? '', dislikes: tastes?.dislikes ?? '',
    allergies: tastes?.allergies ?? '', excluded: tastes?.excluded ?? '',
    ...(memory && { memory }),
  }
}

/** A menu needs tastes and restrictions, and nothing of the health records. */
export function menuContext(records: readonly KitchenRecord[], entries: readonly JournalEntry[], images: readonly string[],
  wishes: MenuRequest['wishes'], note: string, today: string): MenuRequest {
  const tastes = effectiveTastes(records)
  const memory = culinaryMemory(entries, records, today)
  return {
    images: [...images], wishes: [...wishes], note: note.trim().slice(0, 300),
    diet: tastes?.diet ?? null, likes: tastes?.likes ?? '', dislikes: tastes?.dislikes ?? '',
    allergies: tastes?.allergies ?? '', excluded: tastes?.excluded ?? '',
    confirmedLikes: memory.likes.slice(0, 10).map(name => name.slice(0, 80)),
    confirmedDislikes: memory.dislikes.slice(0, 10).map(name => name.slice(0, 80)),
  }
}

/** The restrictions an answer was asked under, to tell when it no longer matches them. */
export const restrictions = ({ diet, allergies, excluded }: Pick<RecipesRequest, 'diet' | 'allergies' | 'excluded'>) =>
  JSON.stringify([diet, allergies.trim(), excluded.trim()])
