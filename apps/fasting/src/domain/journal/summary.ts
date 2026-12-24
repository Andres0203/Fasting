import type { EntryOf } from '../../data/schemas/journal'
import { toLocalInput } from '../fasting/timer'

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
