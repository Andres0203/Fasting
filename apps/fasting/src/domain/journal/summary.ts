import type { EntryOf, JournalEntry } from '../../data/schemas/journal'
import { toLocalInput } from '../fasting/timer'

/**
 * Daily beverage reference derived from EFSA (2010) adequate intakes of total water, 2.5 L for men
 * and 2.0 L for women, minus the roughly 20 % that comes with food. Orientative, not a prescription.
 * Without a declared sex the lower value applies.
 */
export const recommendedGoalMl = (sex: 'male' | 'female' | null) => sex === 'male' ? 2000 : 1600

/**
 * Healthy kidneys clear roughly 800 to 1000 ml of water per hour; drinking faster can lower blood
 * sodium. No official daily upper limit was found, so the caution looks at the last hour only.
 */
export const hourlyCautionMl = 800

export function lastHourMl(rows: readonly EntryOf<'beverage'>[], now: number) {
  return rows.reduce((sum, row) => {
    const age = now - Date.parse(row.at)
    return age >= 0 && age < 3_600_000 ? sum + row.volumeMl : sum
  }, 0)
}

export const localDay = (instant: string) => toLocalInput(instant).slice(0, 10)

export function hydrationTotals(entries: readonly EntryOf<'beverage'>[], day: string) {
  const rows = entries.filter(row => localDay(row.at) === day)
  const byType = new Map<EntryOf<'beverage'>['type'], number>()
  for (const row of rows) byType.set(row.type, (byType.get(row.type) ?? 0) + row.volumeMl)
  return { rows, total: rows.reduce((sum, row) => sum + row.volumeMl, 0), water: byType.get('water') ?? 0, byType }
}

/** `entries` newest first. The average covers the 7 days up to the latest record. */
export function weightSummary(entries: readonly EntryOf<'weight'>[]) {
  if (entries.length === 0) return null
  const latest = entries[0]
  const since = Date.parse(latest.at) - 7 * 86_400_000
  const week = entries.filter(row => Date.parse(row.at) > since)
  return {
    latest: latest.value,
    average: week.reduce((sum, row) => sum + row.value, 0) / week.length,
    count: week.length,
    change: entries.length > 1 ? latest.value - entries[entries.length - 1].value : null,
  }
}

/** Plain totals of one local day. A meal with only one end of the range counts it as both. */
export function daySummary(entries: readonly JournalEntry[], day: string) {
  const isToday = (instant: string) => localDay(instant) === day
  const rows = entries.filter(row => isToday(row.at))
  const meals = rows.filter(row => row.kind === 'meal')
  const estimated = meals.filter(row => row.kcalMin !== null || row.kcalMax !== null)
  const symptoms = [...new Set(rows.flatMap(row => row.kind === 'digestion' ? row.symptoms : []))]
  // Latest value noted today of each scale.
  const moods = rows.filter(row => row.kind === 'mood').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return {
    isToday,
    meals: meals.length,
    kcal: estimated.length === 0 ? null : {
      min: estimated.reduce((sum, row) => sum + (row.kcalMin ?? row.kcalMax!), 0),
      max: estimated.reduce((sum, row) => sum + (row.kcalMax ?? row.kcalMin!), 0),
      meals: estimated.length,
    },
    drinksMl: rows.reduce((sum, row) => sum + (row.kind === 'beverage' ? row.volumeMl : 0), 0),
    symptoms: symptoms.length > 1 ? symptoms.filter(key => key !== 'none') : symptoms,
    hunger: moods.find(row => row.hunger !== null)?.hunger ?? null,
    anxiety: moods.find(row => row.anxiety !== null)?.anxiety ?? null,
  }
}
