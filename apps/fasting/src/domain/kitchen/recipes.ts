import type { mealTypes } from '../../data/schemas/journal'
import type { KitchenRecord } from '../../data/schemas/kitchen'
import type { RecipesRequest } from '../../data/schemas/recipes'

/** Everything a recipe request carries, taken from this device's kitchen and nothing else. */
export function recipesRequest(records: readonly KitchenRecord[], meal: typeof mealTypes[number], extras: boolean): RecipesRequest {
  const tastes = records.find(row => row.kind === 'tastes')
  return {
    meal, extras,
    pantry: records.flatMap(row => row.kind === 'pantry' ? [row.name] : []).slice(0, 120),
    diet: tastes?.diet ?? null, likes: tastes?.likes ?? '', dislikes: tastes?.dislikes ?? '',
    allergies: tastes?.allergies ?? '', excluded: tastes?.excluded ?? '',
  }
}

/** The restrictions an answer was asked under, to tell when it no longer matches them. */
export const restrictions = ({ diet, allergies, excluded }: Pick<RecipesRequest, 'diet' | 'allergies' | 'excluded'>) =>
  JSON.stringify([diet, allergies.trim(), excluded.trim()])
