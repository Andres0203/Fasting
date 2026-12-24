import type { EntryOf, JournalEntry } from '../../data/schemas/journal'
import type { FastSession } from '../../data/schemas/fast-session'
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

export function minutesLabel(minutes: number) {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)} h ${String(whole % 60).padStart(2, '0')} min`
}

/** The last `count` local days, newest first, ending at `today` (YYYY-MM-DD). */
export function lastDays(today: string, count: number) {
  const [year, month, date] = today.split('-').map(Number)
  return Array.from({ length: count }, (_, index) => toLocalInput(new Date(year, month - 1, date - index, 12).toISOString()).slice(0, 10))
}

const average = (values: number[]) => values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length

/** Average clock time. Averaged on the circle so 23:00 and 01:00 give midnight, not noon. */
export function usualTime(instants: readonly string[]) {
  if (instants.length === 0) return null
  let x = 0
  let y = 0
  for (const instant of instants) {
    const date = new Date(instant)
    const angle = (date.getHours() * 60 + date.getMinutes()) / 1440 * 2 * Math.PI
    x += Math.cos(angle)
    y += Math.sin(angle)
  }
  if (Math.hypot(x, y) / instants.length < 1e-6) return null
  const minutes = Math.round((Math.atan2(y, x) / (2 * Math.PI) * 1440 + 1440)) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000

/** Facts of several days, for the person to see patterns. Averages only use days with that record. */
export function periodSummary(entries: readonly JournalEntry[], fasts: readonly FastSession[], today: string, count: number) {
  const days = lastDays(today, count).map(date => {
    const summary = daySummary(entries, date)
    const meals = entries.filter(row => row.kind === 'meal' && localDay(row.at) === date).map(row => row.at)
      .sort((a, b) => Date.parse(a) - Date.parse(b))
    const nights = entries.filter(row => row.kind === 'sleep').filter(row => localDay(row.at) === date)
    const ended = fasts.filter(row => row.endedAt !== null && localDay(row.endedAt) === date)
    return {
      date, ...summary,
      firstMeal: meals[0], lastMeal: meals.at(-1),
      nights,
      sleepMinutes: nights.length === 0 ? null : nights.reduce((sum, row) => sum + span(row.bedAt, row.at), 0),
      fastMinutes: ended.length === 0 ? null : Math.max(...ended.map(row => span(row.startedAt, row.endedAt!))),
      fasts: ended.length,
    }
  }).filter(day => day.meals || day.drinksMl || day.symptoms.length || day.hunger !== null || day.anxiety !== null
    || day.nights.length || day.fasts)
  const some = <T>(values: (T | null | undefined)[]) => values.filter((value): value is T => value != null)
  const symptoms = new Map<(typeof days)[number]['symptoms'][number], number>()
  for (const day of days) for (const key of day.symptoms) symptoms.set(key, (symptoms.get(key) ?? 0) + 1)
  const nights = days.flatMap(day => day.nights)
  const kcal = some(days.map(day => day.kcal))
  return {
    days,
    fasts: days.reduce((sum, day) => sum + day.fasts, 0),
    fastMinutes: average(some(days.map(day => day.fastMinutes))),
    meals: average(days.map(day => day.meals).filter(Boolean)),
    firstMeal: usualTime(some(days.map(day => day.firstMeal))),
    lastMeal: usualTime(some(days.map(day => day.lastMeal))),
    kcal: kcal.length === 0 ? null : { min: average(kcal.map(row => row.min))!, max: average(kcal.map(row => row.max))! },
    drinksMl: average(days.map(day => day.drinksMl).filter(Boolean)),
    sleepMinutes: average(some(days.map(day => day.sleepMinutes))),
    bedTime: usualTime(nights.map(row => row.bedAt)),
    wakeTime: usualTime(nights.map(row => row.at)),
    symptoms: [...symptoms].sort((a, b) => b[1] - a[1]),
  }
}
