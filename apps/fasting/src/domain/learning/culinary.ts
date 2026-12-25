import { mealTypes, type JournalEntry } from '../../data/schemas/journal'
import type { KitchenOf, KitchenRecord, Subject } from '../../data/schemas/kitchen'
import { plain } from '../journal/known-meals'
import { localDay } from '../journal/summary'
import { flagged, mentioned } from '../kitchen/plan'
import { learns } from './areas'
import { effectiveTastes } from './restrictions'

/**
 * Culinary memory, worked out from the records every time it is needed. Nothing inferred is stored,
 * so editing or deleting a record changes it at once. Counts are of days or dishes, never percentages.
 */
export const habitDays = 90
export const habitThreshold = 3
export const ratingDays = 180
export const tasteThreshold = 2
const basics = new Set(['agua', 'sal', 'pimienta', 'aceite', 'aceite vegetal', 'aceite de oliva', 'azucar'])

export type Seen = { name: string; days: number }
export type UsualDish = Seen & { meal: typeof mealTypes[number] | null }
export type Hypothesis = { subject: 'like' | 'dislike'; name: string; dishes: string[] }
export type Dish = { title: string; rating: 'liked' | 'changes' | 'disliked'; changes: string; hungry: boolean }

const daysAgo = (date: string, today: string) => Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000)
const within = (date: string, today: string, days: number) => {
  const age = daysAgo(date, today)
  return age >= 0 && age < days
}

/** Groups what appears on enough different days, most frequent first. */
function often<T>(rows: readonly { key: string; day: string; value: T }[]) {
  const found = new Map<string, { value: T; days: Set<string> }>()
  for (const { key, day, value } of rows) {
    const entry = found.get(key) ?? { value, days: new Set<string>() }
    entry.days.add(day)
    found.set(key, entry)
  }
  return [...found.values()].filter(entry => entry.days.size >= habitThreshold)
    .sort((a, b) => b.days.size - a.days.size)
    .map(entry => ({ ...entry.value, days: entry.days.size }))
}

export function culinaryMemory(entries: readonly JournalEntry[], records: readonly KitchenRecord[], today: string) {
  const tastes = effectiveTastes(records)
  const enabled = learns(records, 'cooking')
  // Newest first: when only some answers fit in a request, the latest ones go.
  const verdicts = records.filter(row => row.kind === 'verdict').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const answered = (subject: Subject, name: string) =>
    verdicts.find(row => row.subject === subject && plain(row.name) === plain(name))?.answer
  // What the person declared always wins over what was observed.
  const restricted = (text: string) => flagged(text, tastes).length > 0
  const unwanted = (name: string) => restricted(name) || mentioned(name, tastes?.dislikes ?? '').length > 0
  const declaredLike = (name: string) => mentioned(name, tastes?.likes ?? '').length > 0

  const meals = entries.filter(row => row.kind === 'meal')
    .filter(row => within(localDay(row.at), today, habitDays))
  const ingredients: Seen[] = enabled ? often(meals.flatMap(meal => meal.items.map(item => ({
    key: plain(item.name), day: localDay(meal.at), value: { name: item.name.slice(0, 80) },
  })))).filter(row => !basics.has(plain(row.name)) && !unwanted(row.name) && !answered('frequent', row.name)) : []
  const dishes: UsualDish[] = enabled ? often(meals.map(meal => ({
    key: `${meal.type}|${plain(meal.description)}`, day: localDay(meal.at),
    value: { name: meal.description.slice(0, 120), meal: meal.type },
  }))).filter(row => !restricted(row.name) && !answered('dish', row.name)) : []

  // Only the latest rating of each recipe counts, so a change of mind replaces the old one.
  const latest = new Map<string, KitchenOf<'cooked'>>()
  for (const row of records.filter((row): row is KitchenOf<'cooked'> => row.kind === 'cooked')
    .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt.localeCompare(b.updatedAt))) {
    if (row.rating && within(row.date, today, ratingDays)) latest.set(plain(row.title), row)
  }
  const rated = enabled ? [...latest.values()].reverse() : []

  const byIngredient = new Map<string, { name: string; liked: string[]; disliked: string[] }>()
  for (const dish of rated) {
    if (dish.rating === 'changes') continue
    for (const name of new Set(dish.ingredients)) {
      const entry = byIngredient.get(plain(name)) ?? { name, liked: [], disliked: [] }
      entry[dish.rating === 'liked' ? 'liked' : 'disliked'].push(dish.title)
      byIngredient.set(plain(name), entry)
    }
  }
  const hypotheses: Hypothesis[] = [...byIngredient.values()].flatMap(({ name, liked, disliked }): Hypothesis[] => {
    if (basics.has(plain(name))) return []
    if (liked.length >= tasteThreshold && !disliked.length && !unwanted(name) && !declaredLike(name) && !answered('like', name)) {
      return [{ subject: 'like', name, dishes: liked }]
    }
    if (disliked.length >= tasteThreshold && !liked.length && !unwanted(name) && !declaredLike(name) && !answered('dislike', name)) {
      return [{ subject: 'dislike', name, dishes: disliked }]
    }
    return []
  })

  const confirmed = (subject: 'like' | 'dislike') => enabled ? verdicts
    .filter(row => row.subject === subject && row.answer === 'confirmed')
    .filter(row => subject === 'like' ? !unwanted(row.name) : !declaredLike(row.name))
    .map(row => row.name) : []

  const times = rated.flatMap(dish => dish.minutes === null ? [] : [dish.minutes]).sort((a, b) => a - b)

  return {
    enabled,
    /** How much there is of what each kind of observation needs. */
    progress: {
      mealDays: new Set(meals.map(meal => localDay(meal.at))).size,
      ratedRecipes: rated.filter(dish => dish.rating !== 'changes').length,
    },
    ingredients,
    dishes,
    hypotheses,
    likes: confirmed('like'),
    dislikes: confirmed('dislike'),
    /** Cooked and rated, newest first, leaving out what mentions a restriction. */
    cooked: rated.filter(dish => !restricted(`${dish.title}, ${dish.ingredients.join(', ')}`))
      .map((dish): Dish => ({ title: dish.title, rating: dish.rating!, changes: dish.changes, hungry: dish.satiety === 'hungry' })),
    avoid: enabled ? [...new Set([
      ...rated.filter(dish => dish.rating === 'disliked').map(dish => dish.title),
      ...verdicts.filter(row => row.subject === 'recipe' && row.answer === 'rejected').map(row => row.name),
    ])] : [],
    cookingMinutes: times.length >= habitThreshold ? times[Math.floor(times.length / 2)] : null,
  }
}

export type CulinaryMemory = ReturnType<typeof culinaryMemory>
