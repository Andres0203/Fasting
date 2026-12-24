import type { JournalEntry, mealTypes } from '../../data/schemas/journal'
import type { KitchenOf, KitchenRecord } from '../../data/schemas/kitchen'
import { knownMeals, plain } from '../journal/known-meals'

export const mealOrder: readonly typeof mealTypes[number][] = ['breakfast', 'lunch', 'snack', 'dinner']

export const planFor = (records: readonly KitchenRecord[], date: string) => records
  .filter(row => row.kind === 'plan').filter(row => row.date === date)
  .sort((a, b) => mealOrder.indexOf(a.meal) - mealOrder.indexOf(b.meal))

/** The first planned meal of the day not yet recorded as eaten. */
export const nextMeal = (records: readonly KitchenRecord[], today: string) =>
  planFor(records, today).find(row => !row.eaten) ?? null

/** The record of a meal written before with the same description, if there is one. */
export const knownFor = (entries: readonly JournalEntry[], description: string) => {
  const found = knownMeals(entries).filter(({ meal }) => plain(meal.description) === plain(description))
  return (found.find(({ meal }) => meal.items.length > 0) ?? found[0])?.meal ?? null
}

/**
 * Ingredients of the planned meals that have a saved breakdown, leaving out what is already at
 * home or on the list. `without` counts the meals whose ingredients are unknown.
 */
export function missingIngredients(plans: readonly KitchenOf<'plan'>[], records: readonly KitchenRecord[],
  entries: readonly JournalEntry[]) {
  const have = new Set(records.flatMap(row => row.kind === 'pantry' || row.kind === 'shopping' ? [plain(row.name)] : []))
  const names: string[] = []
  let without = 0
  for (const plan of plans) {
    const items = knownFor(entries, plan.description)?.items ?? []
    if (items.length === 0) without++
    for (const item of items) {
      const name = item.name.slice(0, 80)
      if (have.has(plain(name))) continue
      have.add(plain(name))
      names.push(name)
    }
  }
  return { names, without }
}

/** Which of the listed words (separated by commas or lines) appear in a text. */
export function mentioned(text: string, list: string) {
  const haystack = ` ${plain(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  return list.split(/[,;\n]/).map(word => word.trim()).filter(word => {
    const needle = plain(word)
    // Plural or singular of the same word also counts.
    return needle.length > 2 && haystack.includes(` ${needle.replace(/(es|s)$/, '')}`)
  })
}

/** Words the person marked as allergy or excluded that appear in a text. A reminder, not a check. */
export const flagged = (text: string, tastes: KitchenOf<'tastes'> | null) =>
  tastes ? mentioned(text, `${tastes.allergies},${tastes.excluded}`) : []
