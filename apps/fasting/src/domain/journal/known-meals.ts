import type { EntryOf, JournalEntry } from '../../data/schemas/journal'

/** Lowercase without accents or extra spaces, to recognise the same meal written twice. */
export const plain = (value: string | null) => (value ?? '')
  .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Meals recorded before, one per description and portion with its latest data, most repeated
 * first. They are derived from the records themselves: deleting those forgets the meal.
 */
export function knownMeals(entries: readonly JournalEntry[]) {
  const found = new Map<string, { meal: EntryOf<'meal'>; times: number }>()
  const meals = entries.filter(row => row.kind === 'meal').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const meal of meals) {
    const key = `${plain(meal.description)}|${plain(meal.portion)}`
    const known = found.get(key)
    if (!known) found.set(key, { meal, times: 1 })
    else {
      known.times++
      // A later entry without figures does not hide the ones already worked out.
      if (known.meal.kcalMin === null && meal.kcalMin !== null) known.meal = meal
    }
  }
  return [...found.values()].sort((a, b) => b.times - a.times)
}

/** Known meals whose description contains every word typed. */
export function matchingMeals(entries: readonly JournalEntry[], typed: string) {
  const words = plain(typed).split(' ').filter(Boolean)
  if (words.join('').length < 3) return []
  return knownMeals(entries).filter(({ meal }) => words.every(word => plain(meal.description).includes(word)))
}
