import type { EntryOf, JournalEntry } from '../../data/schemas/journal'
import { lastDays, localDay } from '../journal/summary'

/**
 * Energy estimates, always as ranges. Resting use follows Mifflin-St Jeor (1990); daily life without
 * exercise multiplies it by 1.2 to 1.4; exercise adds (MET - 1) x kg x hours. None of it is measured.
 */
export type Body = { sex: 'male' | 'female' | null; heightCm: number | null; age: number | null }
export type Range = { low: number; high: number }

const met = { light: 3, moderate: 5, vigorous: 7.5 } as const

export function missingForEstimate(body: Body, kg: number | null) {
  return [kg === null && 'un registro de peso', body.heightCm === null && 'tu estatura',
    body.age === null && 'tu edad'].filter((value): value is string => Boolean(value))
}

export function restingRange(body: Body, kg: number): Range {
  const base = 10 * kg + 6.25 * body.heightCm! - 5 * body.age!
  // Without a declared sex the range spans both formulas.
  const low = base + (body.sex === 'male' ? 5 : -161)
  const high = base + (body.sex === 'female' ? -161 : 5)
  return { low: low * 0.95, high: high * 1.05 }
}

export function exerciseRange(rows: readonly EntryOf<'activity'>[], kg: number): Range {
  const net = rows.reduce((sum, row) => sum + (met[row.effort] - 1) * kg * row.minutes / 60, 0)
  return { low: net * 0.75, high: net * 1.25 }
}

export type Day = {
  date: string
  complete: boolean
  meals: number
  /** Meals without calories, which leave the day without a balance. */
  unknown: number
  intake: Range | null
  spend: Range | null
  /** Spend minus intake: positive means more was used than eaten. */
  balance: Range | null
}

const round = (value: number) => Math.round(value / 10) * 10

/** The last `count` days, oldest first. */
export function energyDays(entries: readonly JournalEntry[], body: Body, today: string, count: number): Day[] {
  const weights = entries.filter((row): row is EntryOf<'weight'> => row.kind === 'weight')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return lastDays(today, count).reverse().map(date => {
    const rows = entries.filter(row => localDay(row.at) === date)
    const meals = rows.filter((row): row is EntryOf<'meal'> => row.kind === 'meal')
    const known = meals.filter(row => row.kcalMin !== null || row.kcalMax !== null)
    const complete = rows.some(row => row.kind === 'day')
    // The weight of that time, or the first one noted afterwards.
    const kg = (weights.findLast(row => localDay(row.at) <= date) ?? weights[0])?.value ?? null
    const intake = meals.length && known.length === meals.length ? {
      low: known.reduce((sum, row) => sum + (row.kcalMin ?? row.kcalMax!), 0),
      high: known.reduce((sum, row) => sum + (row.kcalMax ?? row.kcalMin!), 0),
    } : null
    let spend: Range | null = null
    if (kg !== null && !missingForEstimate(body, kg).length && body.age! >= 18) {
      const rest = restingRange(body, kg)
      const exercise = exerciseRange(rows.filter((row): row is EntryOf<'activity'> => row.kind === 'activity'), kg)
      spend = { low: round(rest.low * 1.2 + exercise.low), high: round(rest.high * 1.4 + exercise.high) }
    }
    return {
      date, complete, meals: meals.length, unknown: meals.length - known.length, intake, spend,
      balance: complete && intake && spend ? { low: round(spend.low - intake.high), high: round(spend.high - intake.low) } : null,
    }
  })
}

export const sign = (balance: Range) => balance.low >= 0 ? 'deficit' : balance.high <= 0 ? 'surplus' : 'unclear'

/** Average of the days that have a balance; it needs three to say anything. */
export function averageBalance(days: readonly Day[]): (Range & { days: number }) | null {
  const found = days.flatMap(day => day.balance ? [day.balance] : [])
  if (found.length < 3) return null
  const mean = (key: keyof Range) => round(found.reduce((sum, row) => sum + row[key], 0) / found.length)
  return { low: mean('low'), high: mean('high'), days: found.length }
}

/** Eating very little, or a very large gap, is never something to celebrate. */
export function tooLittle(day: Day, sex: Body['sex']) {
  return day.complete && day.intake !== null && (day.intake.high < (sex === 'male' ? 1500 : 1200)
    || (day.balance !== null && day.balance.low > 1000))
}
