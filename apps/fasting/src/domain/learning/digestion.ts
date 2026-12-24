import type { EntryOf, JournalEntry } from '../../data/schemas/journal'
import type { KitchenRecord } from '../../data/schemas/kitchen'
import { plain } from '../journal/known-meals'
import { lastDays, localDay } from '../journal/summary'
import { flagged } from '../kitchen/plan'
import { effectiveTastes } from './restrictions'

/**
 * How foods and later discomfort coincide, counted in days. It never says that one caused the other.
 * Only meals the person evaluated count: nothing noted does not mean nothing happened.
 */
export const digestionDays = 90
export const windows = [3, 6, 12, 24] as const
export const evaluatedNeeded = 10
const exposureNeeded = 3
const gapNeeded = 0.2
const basics = new Set(['agua', 'sal'])

export type Level = 'recurrent' | 'possible' | 'tolerated' | 'unclear' | 'insufficient'
export type Food = {
  /** More than one name when they were always eaten together and cannot be told apart. */
  names: string[]
  level: Level
  days: number
  bad: number
  otherDays: number
  otherBad: number
  /** Days with discomfort that also had short sleep or stress, which could explain it too. */
  shortSleep: number
  stress: number
}

export function digestionMemory(entries: readonly JournalEntry[], records: readonly KitchenRecord[], today: string, hours: number) {
  const dates = new Set(lastDays(today, digestionDays))
  const meals = entries.filter((row): row is EntryOf<'meal'> => row.kind === 'meal').filter(row => dates.has(localDay(row.at)))
  const notes = entries.filter((row): row is EntryOf<'digestion'> => row.kind === 'digestion' && row.symptoms.length > 0)
  // Every meal in the window before a note is exposed to it, not only the last one.
  const evaluated = meals.flatMap(meal => {
    const about = notes.filter(note => {
      const after = Date.parse(note.at) - Date.parse(meal.at)
      return note.mealId === meal.id || (after >= 0 && after <= hours * 3_600_000)
    })
    return about.length ? [{ meal, day: localDay(meal.at), bad: about.some(note => !note.symptoms.includes('none')) }] : []
  })
  const fine = evaluated.filter(row => !row.bad).length

  const shortNights = new Set(entries.flatMap(row => row.kind === 'sleep'
    && Date.parse(row.at) - Date.parse(row.bedAt) < 6 * 3_600_000 ? [localDay(row.at)] : []))
  const stressful = new Set(entries.flatMap(row => row.kind === 'mood' && row.triggers.includes('stress') ? [localDay(row.at)] : []))

  const seen = new Map<string, { name: string; rows: typeof evaluated }>()
  for (const row of evaluated) {
    // Without a breakdown the whole dish is the only thing that can be followed.
    const names = row.meal.items.length ? row.meal.items.map(item => item.name) : [row.meal.description]
    for (const name of new Set(names.map(value => value.slice(0, 80)))) {
      if (basics.has(plain(name))) continue
      const entry = seen.get(plain(name)) ?? { name, rows: [] }
      entry.rows.push(row)
      seen.set(plain(name), entry)
    }
  }
  const together = new Map<string, { names: string[]; rows: typeof evaluated }>()
  for (const { name, rows } of seen.values()) {
    const key = rows.map(row => row.meal.id).join()
    const group = together.get(key) ?? { names: [], rows }
    group.names.push(name)
    together.set(key, group)
  }

  const tastes = effectiveTastes(records)
  const dismissed = new Set(records.flatMap(row => row.kind === 'verdict' && row.subject === 'avoid' && row.answer === 'rejected'
    ? [plain(row.name)] : []))
  const allDays = [...new Set(evaluated.map(row => row.day))]
  const badDays = new Set(evaluated.filter(row => row.bad).map(row => row.day))

  const ready = evaluated.length >= evaluatedNeeded && fine > 0
  const foods: Food[] = !ready ? [] : [...together.values()].flatMap(({ names, rows }) => {
    // What the person already excluded needs no observation.
    if (flagged(names.join(', '), tastes).length || names.every(name => dismissed.has(plain(name)))) return []
    const days = new Set(rows.map(row => row.day))
    const worse = [...new Set(rows.filter(row => row.bad).map(row => row.day))]
    const others = allDays.filter(day => !days.has(day))
    const otherBad = others.filter(day => badDays.has(day)).length
    const rate = worse.length / days.size
    let level: Level = 'unclear'
    if (days.size < exposureNeeded) level = 'insufficient'
    else if (worse.length === 0 || (days.size >= 5 && rate <= 0.2)) level = 'tolerated'
    else if (worse.length >= 2) {
      if (others.length < exposureNeeded) level = 'insufficient'
      else if (rate - otherBad / others.length >= gapNeeded) level = worse.length >= 4 && rate >= 0.6 ? 'recurrent' : 'possible'
    }
    return [{
      names, level, days: days.size, bad: worse.length, otherDays: others.length, otherBad,
      shortSleep: worse.filter(day => shortNights.has(day)).length, stress: worse.filter(day => stressful.has(day)).length,
    }]
  }).sort((a, b) => b.bad / b.days - a.bad / a.days || b.days - a.days)

  return { ready, evaluated: evaluated.length, fine, meals: meals.length, foods }
}
