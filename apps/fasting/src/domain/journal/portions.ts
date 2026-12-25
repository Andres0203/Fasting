import type { MealItem } from '../../data/schemas/meal-analysis'

// The count travels inside the portion text ("2 × 1 unidad"), so records and backups keep their format.
const prefix = /^(½|\d{1,2}) × /

export function portionCount(item: MealItem) {
  const found = prefix.exec(item.portion)?.[1]
  return found === '½' ? .5 : found ? Number(found) : 1
}

export const nextCount = (count: number, step: 1 | -1) =>
  step > 0 ? count < 1 ? 1 : Math.min(20, count + 1) : count <= 1 ? .5 : count - 1

/** The same food in another amount: its calories move in proportion. */
export function withCount(item: MealItem, count: number): MealItem {
  const factor = count / portionCount(item)
  const scale = (kcal: number) => Math.min(10000, Math.round(kcal * factor))
  const base = item.portion.replace(prefix, '')
  const portion = count === 1 ? base : `${count === .5 ? '½' : count} × ${base || 'porción'}`
  return { name: item.name, portion: portion.slice(0, 120), kcalMin: scale(item.kcalMin), kcalMax: scale(item.kcalMax) }
}
